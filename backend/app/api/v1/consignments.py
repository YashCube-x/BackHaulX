"""Consignment quoting, booking, tracking, and OTP/e-PoD lifecycle routes (Modules 2, 4, 7)."""

from datetime import datetime, timezone
import hmac
import secrets
from urllib.parse import urlparse

from fastapi import APIRouter, BackgroundTasks, Depends
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import (
    create_ws_tracking_token,
    get_optional_current_user,
    require_roles,
)
from app.db.base import (
    ConsignmentStatus,
    DisputeStatus,
    EscrowEventType,
    SettlementStatus,
    TripStatus,
    UserRole,
)
from app.db.session import get_db
from app.db.types import point_ewkt
from app.models.logistics import (
    Consignment,
    DisputeClaim,
    DriverRating,
    PodRecord,
    ReturnTrip,
    TripAssignment,
)
from app.models.user import DriverProfile, User
from app.schemas.consignment import (
    ConsignmentSummary,
    ConsignmentTrackResponse,
    CreateConsignmentRequest,
    CreateConsignmentResponse,
    DeliverVerifyRequest,
    DeliverVerifyResponse,
    PickupVerifyRequest,
    PickupVerifyResponse,
    QuoteRequest,
    QuoteResponse,
)
from app.services.escrow import record_escrow_event
from app.services.notifications import build_tracking_url
from app.services.geo import encode_polyline, fetch_osrm_route, haversine_m
from app.services.pricing import compute_consignment_quote
from app.services.realtime import realtime_hub
from app.services.state_machine import ensure_consignment_transition
from app.services.trip_sync import recalculate_trip_after_consignment_change
from app.tasks import enqueue_notification

router = APIRouter(prefix="/consignments", tags=["Consignments"])

MAX_OTP_ATTEMPTS = 5


def _generate_otp() -> str:
    return f"{secrets.randbelow(9000) + 1000}"


def _validate_pod_url(url: str) -> str:
    clean = url.strip()
    if clean.startswith("/uploads/"):
        return clean
    parsed = urlparse(clean)
    if parsed.scheme in {"http", "https"} and bool(parsed.netloc):
        return clean
    raise AppError(
        422,
        "INVALID_POD_URL",
        "pod_photo_url must be a valid /uploads/... path or http(s) URL.",
    )


def _to_summary(item: Consignment) -> ConsignmentSummary:
    return ConsignmentSummary(
        id=item.id,
        tracking_code=item.tracking_code,
        title=item.title,
        status=item.status,
        weight_kg=item.weight_kg,
        offered_rate=item.offered_rate,
        pickup_otp=item.pickup_otp,
        delivery_otp=item.delivery_otp,
        assigned_trip_id=item.assigned_trip_id,
        pickup_name=item.pickup_name,
        pickup_lat=item.pickup_lat,
        pickup_lon=item.pickup_lon,
        dropoff_name=item.dropoff_name,
        dropoff_lat=item.dropoff_lat,
        dropoff_lon=item.dropoff_lon,
        volume_cbm=item.volume_cbm,
        cargo_category=item.cargo_category,
        length_cm=item.length_cm,
        width_cm=item.width_cm,
        height_cm=item.height_cm,
    )


@router.post("/quote", response_model=QuoteResponse)
async def get_quote(body: QuoteRequest) -> QuoteResponse:
    """Return instant pooled vs market quote using cached OSRM road distance."""
    route = await fetch_osrm_route(
        [(body.origin_lat, body.origin_lon), (body.dest_lat, body.dest_lon)]
    )
    quote = compute_consignment_quote(
        origin_lat=body.origin_lat,
        origin_lon=body.origin_lon,
        dest_lat=body.dest_lat,
        dest_lon=body.dest_lon,
        weight_kg=body.weight_kg,
        road_km=route.distance_km,
    )
    return QuoteResponse(
        market_rate_inr=quote.market_rate_inr,
        pooled_rate_inr=quote.pooled_rate_inr,
        savings_pct=quote.savings_pct,
    )


@router.post("", response_model=CreateConsignmentResponse, status_code=201)
async def create_consignment(
    body: CreateConsignmentRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(
        require_roles(UserRole.SELLER, UserRole.CUSTOMER, UserRole.ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> CreateConsignmentResponse:
    """Book a new LTL consignment and lock shipper escrow."""
    route = await fetch_osrm_route(
        [(body.pickup_lat, body.pickup_lon), (body.dropoff_lat, body.dropoff_lon)]
    )
    quote = compute_consignment_quote(
        origin_lat=body.pickup_lat,
        origin_lon=body.pickup_lon,
        dest_lat=body.dropoff_lat,
        dest_lon=body.dropoff_lon,
        weight_kg=body.weight_kg,
        road_km=route.distance_km,
    )
    volume_cbm = (
        round(body.volume_cbm, 3)
        if body.volume_cbm is not None
        else round(max(0.1, body.weight_kg / 350.0), 3)
    )
    consignment = Consignment(
        shipper_id=current_user.id,
        title=body.title.strip(),
        weight_kg=body.weight_kg,
        length_cm=body.length_cm,
        width_cm=body.width_cm,
        height_cm=body.height_cm,
        volume_cbm=volume_cbm,
        cargo_category=body.cargo_category,
        pickup_name=body.pickup_name.strip(),
        pickup_lat=body.pickup_lat,
        pickup_lon=body.pickup_lon,
        dropoff_name=body.dropoff_name.strip(),
        dropoff_lat=body.dropoff_lat,
        dropoff_lon=body.dropoff_lon,
        pickup_geom=point_ewkt(body.pickup_lon, body.pickup_lat),
        dropoff_geom=point_ewkt(body.dropoff_lon, body.dropoff_lat),
        window_start=body.window_start,
        window_end=body.window_end,
        market_rate_inr=quote.market_rate_inr,
        offered_rate=quote.pooled_rate_inr,
        status=ConsignmentStatus.CREATED,
        pickup_otp=_generate_otp(),
        delivery_otp=_generate_otp(),
        settlement_status=SettlementStatus.PENDING,
    )
    db.add(consignment)
    await db.flush()

    await record_escrow_event(
        db,
        event_type=EscrowEventType.SHIPPER_ESCROW_LOCK,
        amount_inr=consignment.offered_rate,
        consignment_id=consignment.id,
        user_id=current_user.id,
        idempotency_key=f"escrow-lock:consignment:{consignment.id}",
        metadata={"title": consignment.title},
    )
    await db.commit()
    await db.refresh(consignment)

    enqueue_notification(
        consignment_id=consignment.id,
        user_id=current_user.id,
        recipient=current_user.phone_normalized or current_user.phone,
        channel="WHATSAPP",
        template="BOOKING_TRACKING_LINK",
        variables={
            "tracking_code": consignment.tracking_code,
            "track_url": build_tracking_url(consignment.tracking_code),
        },
        background_tasks=background_tasks,
        db=db,
    )

    return CreateConsignmentResponse(
        id=consignment.id,
        tracking_code=consignment.tracking_code,
        status=consignment.status,
        pickup_otp=consignment.pickup_otp,
        delivery_otp=consignment.delivery_otp,
    )


@router.get("/my", response_model=list[ConsignmentSummary])
async def list_my_consignments(
    current_user: User = Depends(
        require_roles(UserRole.SELLER, UserRole.CUSTOMER, UserRole.ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> list[ConsignmentSummary]:
    """List consignments belonging to the authenticated seller/customer."""
    res = await db.execute(
        select(Consignment)
        .where(Consignment.shipper_id == current_user.id)
        .order_by(Consignment.created_at.desc(), Consignment.id.desc())
    )
    return [_to_summary(row) for row in res.scalars().all()]


@router.get("/{id}/track", response_model=ConsignmentTrackResponse)
async def track_consignment(
    id: str,
    current_user: User | None = Depends(get_optional_current_user),
    db: AsyncSession = Depends(get_db),
) -> ConsignmentTrackResponse:
    """Live tracking snapshot by opaque tracking_code (public) or numeric id (authorized participants)."""
    lookup = id.strip()
    lookup_by_numeric_id = lookup.isdigit()
    if lookup_by_numeric_id:
        res = await db.execute(select(Consignment).where(Consignment.id == int(lookup)))
    else:
        res = await db.execute(
            select(Consignment).where(Consignment.tracking_code == lookup.upper())
        )
    consignment = res.scalar_one_or_none()
    if consignment is None:
        raise AppError(
            404,
            "CONSIGNMENT_NOT_FOUND",
            "Consignment not found.",
            {"tracking_id": lookup},
        )

    trip_id = consignment.assigned_trip_id
    trip: ReturnTrip | None = None
    if trip_id is not None:
        trip_res = await db.execute(select(ReturnTrip).where(ReturnTrip.id == trip_id))
        trip = trip_res.scalar_one_or_none()

    # Prevent unauthenticated enumeration of sequential numeric consignment IDs.
    if lookup_by_numeric_id:
        is_authorized = current_user is not None and (
            current_user.role == UserRole.ADMIN
            or consignment.shipper_id == current_user.id
            or (trip is not None and trip.driver_id == current_user.id)
        )
        if not is_authorized:
            raise AppError(
                404,
                "CONSIGNMENT_NOT_FOUND",
                "Consignment not found.",
                {"tracking_id": lookup},
            )

    driver_name: str | None = None
    vehicle_reg: str | None = None
    eta_minutes: int | None = None
    last_lat: float | None = None
    last_lon: float | None = None
    route_polyline: str | None = encode_polyline(
        [
            (consignment.pickup_lat, consignment.pickup_lon),
            (consignment.dropoff_lat, consignment.dropoff_lon),
        ]
    )

    if trip is not None:
        if trip.route_polyline:
            route_polyline = trip.route_polyline
        eta_minutes = trip.eta_minutes or int(round(trip.baseline_duration_min or 0)) or None
        last_lat = trip.last_lat
        last_lon = trip.last_lon

        live = await realtime_hub.get_trip_location(trip.id)
        if live is not None:
            last_lat = live.get("lat", last_lat)
            last_lon = live.get("lon", last_lon)
            if live.get("eta_minutes") is not None:
                eta_minutes = live["eta_minutes"]

        drv_res = await db.execute(
            select(User)
            .options(selectinload(User.driver_profile))
            .where(User.id == trip.driver_id)
        )
        driver = drv_res.scalar_one_or_none()
        if driver is not None:
            driver_name = driver.name
            if driver.driver_profile is not None:
                vehicle_reg = driver.driver_profile.vehicle_reg

    return ConsignmentTrackResponse(
        id=consignment.id,
        tracking_code=consignment.tracking_code,
        status=consignment.status,
        trip_id=trip_id,
        ws_token=create_ws_tracking_token(trip_id) if trip_id is not None else None,
        driver_name=driver_name,
        vehicle_reg=vehicle_reg,
        eta_minutes=eta_minutes,
        last_lat=last_lat,
        last_lon=last_lon,
        route_polyline=route_polyline,
    )


async def _load_driver_consignment(
    db: AsyncSession,
    consignment_id: int,
    driver_id: int,
    *,
    for_update: bool = False,
) -> tuple[Consignment, ReturnTrip]:
    stmt = select(Consignment).where(Consignment.id == consignment_id)
    if for_update and db.bind is not None and db.bind.dialect.name == "postgresql":
        stmt = stmt.with_for_update()
    res = await db.execute(stmt)
    consignment = res.scalar_one_or_none()
    if consignment is None:
        raise AppError(
            404,
            "CONSIGNMENT_NOT_FOUND",
            "Consignment not found.",
            {"consignment_id": consignment_id},
        )
    if consignment.assigned_trip_id is None:
        raise AppError(
            400,
            "INVALID_STATE_TRANSITION",
            "Consignment is not assigned to any trip yet.",
            {"current_status": consignment.status.value},
        )
    trip_stmt = select(ReturnTrip).where(ReturnTrip.id == consignment.assigned_trip_id)
    if for_update and db.bind is not None and db.bind.dialect.name == "postgresql":
        trip_stmt = trip_stmt.with_for_update()
    trip_res = await db.execute(trip_stmt)
    trip = trip_res.scalar_one_or_none()
    if trip is None or trip.driver_id != driver_id:
        raise AppError(
            403,
            "FORBIDDEN",
            "Only the assigned driver can verify pickup or delivery for this consignment.",
        )
    return consignment, trip


def _check_geofence_or_override(
    *,
    consignment: Consignment,
    actual_lat: float,
    actual_lon: float,
    target_lat: float,
    target_lon: float,
    override_code: str | None,
    stage_label: str,
) -> None:
    settings = get_settings()
    enforced = settings.enforce_geofence or settings.environment.strip().lower() == "production"
    if not enforced:
        return
    dist_m = haversine_m(actual_lat, actual_lon, target_lat, target_lon)
    if dist_m <= settings.geofence_radius_meters:
        return
    if (
        override_code
        and consignment.geofence_override_code
        and hmac.compare_digest(override_code.strip().upper(), consignment.geofence_override_code)
    ):
        return
    raise AppError(
        400,
        "GEOFENCE_VIOLATION",
        f"Driver must be within the {stage_label} geofence (or supply an Ops override code) to verify OTP.",
        {"distance_meters": round(dist_m, 1)},
    )


@router.post("/{id}/pickup-verify", response_model=PickupVerifyResponse)
async def verify_pickup(
    id: int,
    body: PickupVerifyRequest,
    current_user: User = Depends(require_roles(UserRole.DRIVER)),
    db: AsyncSession = Depends(get_db),
) -> PickupVerifyResponse:
    """Verify 4-digit Pickup OTP and transition consignment to PICKED_UP."""
    consignment, trip = await _load_driver_consignment(db, id, current_user.id, for_update=True)
    ensure_consignment_transition(consignment.status, ConsignmentStatus.PICKED_UP)

    if consignment.otp_failed_attempts >= MAX_OTP_ATTEMPTS:
        raise AppError(
            429,
            "OTP_LOCKED",
            "Too many failed OTP attempts. Contact Ops Admin for manual override.",
        )

    _check_geofence_or_override(
        consignment=consignment,
        actual_lat=body.lat,
        actual_lon=body.lon,
        target_lat=consignment.pickup_lat,
        target_lon=consignment.pickup_lon,
        override_code=body.override_code,
        stage_label="pickup",
    )

    if not hmac.compare_digest(body.otp.strip(), consignment.pickup_otp):
        consignment.otp_failed_attempts += 1
        await db.commit()
        raise AppError(
            403,
            "OTP_INVALID",
            "Wrong pickup OTP. Ask the sender for the 4-digit code.",
        )

    now = datetime.now(timezone.utc)
    consignment.status = ConsignmentStatus.PICKED_UP
    consignment.otp_failed_attempts = 0
    trip.status = TripStatus.IN_PROGRESS

    pod_res = await db.execute(
        select(PodRecord).where(PodRecord.consignment_id == consignment.id)
    )
    pod = pod_res.scalar_one_or_none()
    if pod is None:
        pod = PodRecord(
            consignment_id=consignment.id,
            trip_id=trip.id,
            driver_id=current_user.id,
        )
        db.add(pod)
    pod.pickup_verified_at = now
    pod.pickup_lat = body.lat
    pod.pickup_lon = body.lon

    await db.commit()
    await realtime_hub.broadcast_status_change(
        trip_id=trip.id,
        consignment_id=consignment.id,
        new_status=ConsignmentStatus.PICKED_UP.value,
    )
    return PickupVerifyResponse(status=ConsignmentStatus.PICKED_UP)


@router.post("/{id}/deliver-verify", response_model=DeliverVerifyResponse)
async def verify_delivery(
    id: int,
    body: DeliverVerifyRequest,
    current_user: User = Depends(require_roles(UserRole.DRIVER)),
    db: AsyncSession = Depends(get_db),
) -> DeliverVerifyResponse:
    """Verify 4-digit Delivery OTP + e-PoD photo and settle consignment."""
    consignment, trip = await _load_driver_consignment(db, id, current_user.id, for_update=True)
    ensure_consignment_transition(consignment.status, ConsignmentStatus.DELIVERED)

    if consignment.otp_failed_attempts >= MAX_OTP_ATTEMPTS:
        raise AppError(
            429,
            "OTP_LOCKED",
            "Too many failed OTP attempts. Contact Ops Admin for manual override.",
        )

    pod_photo_url = _validate_pod_url(body.pod_photo_url)

    _check_geofence_or_override(
        consignment=consignment,
        actual_lat=body.lat,
        actual_lon=body.lon,
        target_lat=consignment.dropoff_lat,
        target_lon=consignment.dropoff_lon,
        override_code=body.override_code,
        stage_label="dropoff",
    )

    if not hmac.compare_digest(body.otp.strip(), consignment.delivery_otp):
        consignment.otp_failed_attempts += 1
        await db.commit()
        raise AppError(
            403,
            "OTP_INVALID",
            "Wrong delivery OTP. Ask the receiver for the 4-digit code.",
        )

    now = datetime.now(timezone.utc)
    consignment.status = ConsignmentStatus.DELIVERED
    consignment.otp_failed_attempts = 0
    open_dispute = (
        await db.execute(
            select(DisputeClaim.id).where(
                DisputeClaim.consignment_id == consignment.id,
                DisputeClaim.status.in_([DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW]),
            )
        )
    ).scalar_one_or_none()
    consignment.settlement_status = (
        SettlementStatus.ON_HOLD if open_dispute is not None else SettlementStatus.SETTLED
    )

    pod_res = await db.execute(
        select(PodRecord).where(PodRecord.consignment_id == consignment.id)
    )
    pod = pod_res.scalar_one_or_none()
    if pod is None:
        pod = PodRecord(
            consignment_id=consignment.id,
            trip_id=trip.id,
            driver_id=current_user.id,
        )
        db.add(pod)
    pod.delivered_at = now
    pod.delivery_lat = body.lat
    pod.delivery_lon = body.lon
    pod.pod_photo_url = pod_photo_url

    if open_dispute is None:
        await record_escrow_event(
            db,
            event_type=EscrowEventType.DRIVER_SETTLEMENT_40,
            amount_inr=round(consignment.offered_rate * 0.4, 2),
            consignment_id=consignment.id,
            trip_id=trip.id,
            user_id=current_user.id,
            idempotency_key=f"settlement-40:consignment:{consignment.id}",
            metadata={"pod_photo_url": pod_photo_url},
        )

    drv_prof = (
        await db.execute(
            select(DriverProfile).where(DriverProfile.user_id == current_user.id)
        )
    ).scalar_one_or_none()
    if drv_prof is not None:
        drv_prof.completed_trips_count += 1

    # Check if all consignments assigned to this trip are delivered/settled.
    trip_cons_res = await db.execute(
        select(Consignment).where(Consignment.assigned_trip_id == trip.id)
    )
    trip_consignments = list(trip_cons_res.scalars().all())
    if trip_consignments and all(
        c.id == consignment.id
        or c.status in {ConsignmentStatus.DELIVERED, ConsignmentStatus.SETTLED}
        for c in trip_consignments
    ):
        trip.status = TripStatus.COMPLETED

    await db.commit()
    await realtime_hub.broadcast_status_change(
        trip_id=trip.id,
        consignment_id=consignment.id,
        new_status=ConsignmentStatus.DELIVERED.value,
    )
    return DeliverVerifyResponse(
        status=ConsignmentStatus.DELIVERED,
        settlement_status=consignment.settlement_status.value,
    )


@router.post("/{id}/cancel")
async def cancel_consignment(
    id: int,
    current_user: User = Depends(
        require_roles(UserRole.SELLER, UserRole.CUSTOMER, UserRole.ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str | int]:
    """Cancel a consignment prior to pickup, detach TripAssignment, and record refund."""
    stmt = select(Consignment).where(Consignment.id == id)
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        stmt = stmt.with_for_update()
    res = await db.execute(stmt)
    consignment = res.scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")
    if current_user.role != UserRole.ADMIN and consignment.shipper_id != current_user.id:
        raise AppError(403, "FORBIDDEN", "You cannot cancel another user's consignment.")

    ensure_consignment_transition(consignment.status, ConsignmentStatus.CANCELLED)
    prev_trip_id = consignment.assigned_trip_id
    await db.execute(
        delete(TripAssignment).where(TripAssignment.consignment_id == consignment.id)
    )
    consignment.status = ConsignmentStatus.CANCELLED
    consignment.assigned_trip_id = None
    consignment.settlement_status = SettlementStatus.PENDING

    await record_escrow_event(
        db,
        event_type=EscrowEventType.REFUND,
        amount_inr=consignment.offered_rate,
        consignment_id=consignment.id,
        trip_id=prev_trip_id,
        user_id=consignment.shipper_id,
        idempotency_key=f"refund:consignment:{consignment.id}",
    )

    if prev_trip_id is not None:
        t_stmt = select(ReturnTrip).where(ReturnTrip.id == prev_trip_id)
        if db.bind is not None and db.bind.dialect.name == "postgresql":
            t_stmt = t_stmt.with_for_update()
        prev_trip = (await db.execute(t_stmt)).scalar_one_or_none()
        if prev_trip is not None:
            await recalculate_trip_after_consignment_change(db, prev_trip)

    await db.commit()
    if prev_trip_id is not None:
        await realtime_hub.broadcast_status_change(
            trip_id=prev_trip_id,
            consignment_id=consignment.id,
            new_status=ConsignmentStatus.CANCELLED.value,
        )
    return {"id": consignment.id, "status": ConsignmentStatus.CANCELLED.value}


class RateDriverRequest(BaseModel):
    """Shipper post-delivery rating for the assigned driver (1-5)."""

    score: int = Field(..., ge=1, le=5)
    comment: str | None = Field(default=None, max_length=500)


@router.post("/{id}/rate")
async def rate_consignment_driver(
    id: int,
    body: RateDriverRequest,
    current_user: User = Depends(
        require_roles(UserRole.SELLER, UserRole.CUSTOMER, UserRole.ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int | float]:
    """Rate the driver after delivery and update DriverProfile.reliability_score."""
    consignment = (
        await db.execute(select(Consignment).where(Consignment.id == id))
    ).scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")
    if current_user.role != UserRole.ADMIN and consignment.shipper_id != current_user.id:
        raise AppError(403, "FORBIDDEN", "You can only rate deliveries for your own consignments.")
    if consignment.status not in {ConsignmentStatus.DELIVERED, ConsignmentStatus.SETTLED}:
        raise AppError(
            400,
            "RATING_NOT_ALLOWED",
            "Drivers can only be rated after consignment delivery.",
        )
    if consignment.assigned_trip_id is None:
        raise AppError(400, "NO_DRIVER_ASSIGNED", "No trip assigned to this consignment.")

    existing = (
        await db.execute(select(DriverRating).where(DriverRating.consignment_id == consignment.id))
    ).scalar_one_or_none()
    if existing is not None:
        raise AppError(409, "ALREADY_RATED", "This consignment has already been rated.")

    trip = (
        await db.execute(select(ReturnTrip).where(ReturnTrip.id == consignment.assigned_trip_id))
    ).scalar_one_or_none()
    if trip is None:
        raise AppError(404, "TRIP_NOT_FOUND", "Assigned trip not found.")

    rating = DriverRating(
        consignment_id=consignment.id,
        trip_id=trip.id,
        driver_id=trip.driver_id,
        rater_user_id=current_user.id,
        score=body.score,
        comment=body.comment.strip() if body.comment else None,
    )
    db.add(rating)

    profile = (
        await db.execute(select(DriverProfile).where(DriverProfile.user_id == trip.driver_id))
    ).scalar_one_or_none()
    if profile is not None:
        prev_total = profile.reliability_score * max(1, profile.rating_count)
        new_count = profile.rating_count + 1
        profile.rating_count = new_count
        profile.reliability_score = round(
            max(1.0, min(5.0, (prev_total + body.score) / (new_count + (1 if new_count == 1 else 0)))),
            2,
        )

    await db.commit()
    return {
        "consignment_id": consignment.id,
        "driver_id": trip.driver_id,
        "score": body.score,
        "reliability_score": profile.reliability_score if profile is not None else float(body.score),
    }
