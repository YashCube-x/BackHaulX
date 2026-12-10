"""Driver trip matching, atomic bundle acceptance, decline, and live GPS routes (Modules 2, 3, 7)."""

from datetime import datetime, timezone
import asyncio
import json
from urllib.parse import urlencode

from fastapi import APIRouter, Body, Depends
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import require_roles, require_verified_driver
from app.db.base import (
    ConsignmentStatus,
    EscrowEventType,
    SettlementStatus,
    TripStatus,
    UserRole,
)
from app.db.session import get_db
from app.db.types import linestring_ewkt
from app.models.logistics import Consignment, ReturnTrip, TripAssignment
from app.models.user import User
from app.schemas.consignment import DriverConsignmentItem
from app.schemas.trip import (
    ActiveTripResponse,
    TripAcceptRequest,
    TripAcceptResponse,
    TripDeclineResponse,
    TripEconomics,
    TripLocationRequest,
    TripLocationResponse,
    TripMatchRequest,
    TripMatchResponse,
)
from app.services.escrow import record_escrow_event
from app.services.geo import (
    fetch_osrm_route,
    fetch_osrm_table,
    prune_corridor_consignments,
)
from app.services.optimizer import (
    MAX_SOLVER_CANDIDATES,
    are_cargo_categories_compatible,
    build_solver_coords,
    solve_pdptw_bundle,
)
from app.services.pricing import compute_detour_cost_inr
from app.services.realtime import realtime_hub
from app.services.trip_sync import record_trip_location

router = APIRouter(prefix="/trips", tags=["Trips"])


def _to_driver_consignment(item: Consignment) -> DriverConsignmentItem:
    return DriverConsignmentItem(
        id=item.id,
        tracking_code=item.tracking_code,
        title=item.title,
        status=item.status,
        weight_kg=item.weight_kg,
        offered_rate=item.offered_rate,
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


def _build_google_maps_url(
    trip: ReturnTrip,
    route_steps: list[dict[str, object]],
) -> str:
    waypoints = [
        f"{step['lat']},{step['lon']}"
        for step in route_steps
        if step.get("type") in {"PICKUP", "DROPOFF"}
    ]
    params: dict[str, str] = {
        "api": "1",
        "origin": f"{trip.origin_lat},{trip.origin_lon}",
        "destination": f"{trip.dest_lat},{trip.dest_lon}",
        "travelmode": "driving",
    }
    if waypoints:
        params["waypoints"] = "|".join(waypoints[:20])
    return f"https://www.google.com/maps/dir/?{urlencode(params)}"


@router.post("/match", response_model=TripMatchResponse)
async def match_return_trip(
    body: TripMatchRequest,
    current_user: User = Depends(require_verified_driver),
    db: AsyncSession = Depends(get_db),
) -> TripMatchResponse:
    """Broadcast empty return trip, prune 15km PostGIS corridor, and run OR-Tools PDPTW."""
    active_res = await db.execute(
        select(ReturnTrip.id)
        .where(
            ReturnTrip.driver_id == current_user.id,
            ReturnTrip.status.in_([TripStatus.ASSIGNED, TripStatus.IN_PROGRESS]),
        )
        .limit(1)
    )
    if active_res.scalar_one_or_none() is not None:
        raise AppError(
            409,
            "DRIVER_HAS_ACTIVE_TRIP",
            "Complete your active trip before matching new loads.",
        )

    profile_cap = (
        current_user.driver_profile.capacity_kg
        if current_user.driver_profile and current_user.driver_profile.capacity_kg
        else body.vehicle_capacity_kg
    )
    effective_capacity = min(body.vehicle_capacity_kg, profile_cap)
    profile_cap_cbm = (
        current_user.driver_profile.capacity_cbm
        if current_user.driver_profile and current_user.driver_profile.capacity_cbm
        else 36.0
    )
    effective_capacity_cbm = min(
        body.vehicle_capacity_cbm or profile_cap_cbm,
        profile_cap_cbm,
    )

    route = await fetch_osrm_route(
        [(body.origin_lat, body.origin_lon), (body.dest_lat, body.dest_lon)]
    )
    candidates = await prune_corridor_consignments(
        db,
        route_points=route.points,
        buffer_meters=body.buffer_meters,
        vehicle_capacity_kg=effective_capacity,
        vehicle_capacity_cbm=effective_capacity_cbm,
    )

    solver_pool = candidates[:MAX_SOLVER_CANDIDATES]
    osrm_table = None
    if solver_pool:
        solver_coords = build_solver_coords(
            origin_lat=body.origin_lat,
            origin_lon=body.origin_lon,
            dest_lat=body.dest_lat,
            dest_lon=body.dest_lon,
            candidates=solver_pool,
        )
        osrm_table = await fetch_osrm_table(solver_coords)

    bundle = await asyncio.to_thread(
        solve_pdptw_bundle,
        origin_name=body.origin_name.strip(),
        origin_lat=body.origin_lat,
        origin_lon=body.origin_lon,
        dest_name=body.dest_name.strip(),
        dest_lat=body.dest_lat,
        dest_lon=body.dest_lon,
        vehicle_capacity_kg=effective_capacity,
        vehicle_capacity_cbm=effective_capacity_cbm,
        allowed_cargo_categories=body.allowed_cargo_categories,
        osrm_distance_matrix_m=osrm_table[0] if osrm_table else None,
        osrm_duration_matrix_min=osrm_table[1] if osrm_table else None,
        departure_time=datetime.now(timezone.utc),
        enforce_curfew_windows=body.enforce_curfew_windows,
        deadline_minutes=body.deadline_minutes,
        baseline_distance_km=route.distance_km,
        candidates=solver_pool,
    )

    # Re-fetch multi-stop route geometry when stops were matched so /track has full polyline
    # and detour_km/detour_cost reflect real OSRM road distance when available.
    final_polyline = route.polyline
    final_geom_points = route.points
    detour_km = bundle.detour_km
    detour_cost = bundle.detour_cost
    net_profit = bundle.net_profit
    if bundle.selected_consignments:
        stop_coords = [
            (float(step["lat"]), float(step["lon"])) for step in bundle.route_steps
        ]
        if len(stop_coords) >= 2:
            full_route = await fetch_osrm_route(stop_coords)
            final_polyline = full_route.polyline
            final_geom_points = full_route.points
            if full_route.source == "osrm" and route.source == "osrm":
                detour_km = round(max(0.0, full_route.distance_km - route.distance_km), 2)
                detour_cost = compute_detour_cost_inr(
                    detour_km, len(bundle.selected_consignments) * 2
                )
                net_profit = round(bundle.gross_billing - detour_cost, 2)

    matched_ids = [c.id for c in bundle.selected_consignments]
    trip = ReturnTrip(
        driver_id=current_user.id,
        origin_name=body.origin_name.strip(),
        origin_lat=body.origin_lat,
        origin_lon=body.origin_lon,
        dest_name=body.dest_name.strip(),
        dest_lat=body.dest_lat,
        dest_lon=body.dest_lon,
        vehicle_capacity_kg=effective_capacity,
        vehicle_capacity_cbm=effective_capacity_cbm,
        deadline_minutes=body.deadline_minutes,
        buffer_meters=body.buffer_meters,
        status=TripStatus.MATCHED,
        route_polyline=final_polyline,
        route_geom=linestring_ewkt(final_geom_points),
        baseline_distance_km=route.distance_km,
        baseline_duration_min=route.duration_min,
        gross_billing_inr=bundle.gross_billing,
        detour_km=detour_km,
        detour_cost_inr=detour_cost,
        net_profit_inr=net_profit,
        advance_60_pct_inr=bundle.advance_60_pct,
        route_steps_json=json.dumps(bundle.route_steps),
        matched_consignment_ids_json=json.dumps(matched_ids),
        last_lat=body.origin_lat,
        last_lon=body.origin_lon,
        eta_minutes=bundle.estimated_duration_min,
    )
    db.add(trip)
    await db.commit()
    await db.refresh(trip)

    return TripMatchResponse(
        trip_id=trip.id,
        job_status="COMPLETED" if bundle.selected_consignments else "NO_MATCH",
        matched_consignments=[
            _to_driver_consignment(c) for c in bundle.selected_consignments
        ],
        route_steps=bundle.route_steps,
        economics=TripEconomics(
            gross_billing=bundle.gross_billing,
            detour_cost=detour_cost,
            net_profit=net_profit,
            advance_60_pct=bundle.advance_60_pct,
        ),
    )


@router.get("/active", response_model=ActiveTripResponse | None)
async def get_active_trip(
    current_user: User = Depends(require_roles(UserRole.DRIVER)),
    db: AsyncSession = Depends(get_db),
) -> ActiveTripResponse | None:
    """Return the authenticated driver's active (ASSIGNED / IN_PROGRESS) trip and loads."""
    trip_res = await db.execute(
        select(ReturnTrip)
        .where(
            ReturnTrip.driver_id == current_user.id,
            ReturnTrip.status.in_([TripStatus.ASSIGNED, TripStatus.IN_PROGRESS]),
        )
        .order_by(ReturnTrip.id.desc())
        .limit(1)
    )
    trip = trip_res.scalar_one_or_none()
    if trip is None:
        return None

    cons_res = await db.execute(
        select(Consignment)
        .join(TripAssignment, TripAssignment.consignment_id == Consignment.id)
        .where(TripAssignment.trip_id == trip.id)
        .order_by(TripAssignment.sequence_order.asc(), Consignment.id.asc())
    )
    consignments = list(cons_res.scalars().all())
    steps: list[dict[str, object]] = json.loads(trip.route_steps_json or "[]")
    return ActiveTripResponse(
        trip_id=trip.id,
        status=trip.status.value,
        origin_name=trip.origin_name,
        dest_name=trip.dest_name,
        advance_amount=trip.advance_60_pct_inr,
        google_maps_url=_build_google_maps_url(trip, steps),
        consignments=[_to_driver_consignment(c) for c in consignments],
    )


@router.post("/{trip_id}/accept", response_model=TripAcceptResponse)
async def accept_trip(
    trip_id: int,
    body: TripAcceptRequest | None = Body(default=None),
    current_user: User = Depends(require_verified_driver),
    db: AsyncSession = Depends(get_db),
) -> TripAcceptResponse:
    """Atomically lock matched consignments (whole or partial) using pessimistic DB locking."""
    trip_stmt = select(ReturnTrip).where(ReturnTrip.id == trip_id)
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        trip_stmt = trip_stmt.with_for_update()

    trip_res = await db.execute(trip_stmt)
    trip = trip_res.scalar_one_or_none()
    if trip is None:
        raise AppError(404, "TRIP_NOT_FOUND", "Return trip not found.", {"trip_id": trip_id})
    if trip.driver_id != current_user.id:
        raise AppError(403, "FORBIDDEN", "You do not own this return trip.")

    if trip.status == TripStatus.ASSIGNED:
        assigned_res = await db.execute(
            select(TripAssignment.consignment_id).where(TripAssignment.trip_id == trip.id)
        )
        assigned_ids = set(assigned_res.scalars().all())
        requested_set = (
            set(body.consignment_ids)
            if body is not None and body.consignment_ids is not None
            else None
        )
        if assigned_ids and (requested_set is None or requested_set == assigned_ids):
            steps = json.loads(trip.route_steps_json or "[]")
            return TripAcceptResponse(
                trip_id=trip.id,
                status="ASSIGNED",
                advance_amount=trip.advance_60_pct_inr,
                google_maps_url=_build_google_maps_url(trip, steps),
            )

    if trip.status != TripStatus.MATCHED:
        raise AppError(
            409,
            "TRIP_NOT_AVAILABLE",
            f"Trip cannot be accepted in status {trip.status.value}.",
            {"status": trip.status.value},
        )

    matched_ids: list[int] = json.loads(trip.matched_consignment_ids_json or "[]")
    if body is not None and body.consignment_ids is not None:
        requested_ids = list(dict.fromkeys(body.consignment_ids))
        if not requested_ids:
            raise AppError(
                422,
                "EMPTY_SELECTION",
                "consignment_ids cannot be empty when provided.",
            )
        invalid = [cid for cid in requested_ids if cid not in matched_ids]
        if invalid:
            raise AppError(
                400,
                "INVALID_CONSIGNMENT_SELECTION",
                "Some requested consignments were not part of this trip match.",
                {"invalid_ids": invalid},
            )
        target_ids = requested_ids
    else:
        target_ids = matched_ids

    if not target_ids:
        raise AppError(
            400,
            "NO_MATCHED_CONSIGNMENTS",
            "This trip has no matched consignments to accept.",
        )

    # Lock target consignment rows in deterministic ID order to prevent deadlocks.
    ordered_ids = sorted(target_ids)
    cons_stmt = (
        select(Consignment)
        .where(Consignment.id.in_(ordered_ids))
        .order_by(Consignment.id.asc())
    )
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        cons_stmt = cons_stmt.with_for_update()

    cons_res = await db.execute(cons_stmt)
    consignments = list(cons_res.scalars().all())
    if len(consignments) != len(ordered_ids):
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "One or more consignments do not exist.")

    existing_assign_res = await db.execute(
        select(TripAssignment.consignment_id).where(
            TripAssignment.consignment_id.in_(ordered_ids)
        )
    )
    already_assigned = set(existing_assign_res.scalars().all())

    for c in consignments:
        if (
            c.id in already_assigned
            or c.assigned_trip_id is not None
            or c.status not in {ConsignmentStatus.CREATED, ConsignmentStatus.CORRIDOR_MATCHED}
        ):
            locked_id = c.id
            await db.rollback()
            raise AppError(
                409,
                "CONSIGNMENT_ALREADY_LOCKED",
                "This consignment was accepted by another driver.",
                {"consignment_id": locked_id},
            )

    total_weight = sum(c.weight_kg for c in consignments)
    if total_weight > trip.vehicle_capacity_kg:
        raise AppError(
            400,
            "CAPACITY_EXCEEDED",
            "Selected consignments exceed vehicle capacity.",
            {"total_weight_kg": total_weight, "capacity_kg": trip.vehicle_capacity_kg},
        )
    total_volume = round(sum(c.volume_cbm for c in consignments), 3)
    if total_volume > trip.vehicle_capacity_cbm:
        raise AppError(
            400,
            "VOLUME_CAPACITY_EXCEEDED",
            "Selected consignments exceed vehicle volumetric capacity (m3).",
            {"total_volume_cbm": total_volume, "capacity_cbm": trip.vehicle_capacity_cbm},
        )
    for i in range(len(consignments)):
        for j in range(i + 1, len(consignments)):
            if not are_cargo_categories_compatible(
                consignments[i].cargo_category, consignments[j].cargo_category
            ):
                raise AppError(
                    400,
                    "INCOMPATIBLE_CARGO",
                    "Selected consignments contain incompatible cargo categories.",
                    {
                        "categories": [
                            consignments[i].cargo_category.value,
                            consignments[j].cargo_category.value,
                        ]
                    },
                )

    steps: list[dict[str, object]] = json.loads(trip.route_steps_json or "[]")
    if len(ordered_ids) == len(matched_ids):
        filtered_steps = steps
        gross_billing = round(sum(c.offered_rate for c in consignments), 2)
        detour_km = trip.detour_km
        detour_cost = trip.detour_cost_inr
        net_profit = round(gross_billing - detour_cost, 2)
        advance_60_pct = round(gross_billing * 0.60, 2)
    else:
        sub_bundle = solve_pdptw_bundle(
            origin_name=trip.origin_name,
            origin_lat=trip.origin_lat,
            origin_lon=trip.origin_lon,
            dest_name=trip.dest_name,
            dest_lat=trip.dest_lat,
            dest_lon=trip.dest_lon,
            vehicle_capacity_kg=trip.vehicle_capacity_kg,
            vehicle_capacity_cbm=trip.vehicle_capacity_cbm,
            deadline_minutes=trip.deadline_minutes,
            baseline_distance_km=trip.baseline_distance_km,
            candidates=consignments,
        )
        filtered_steps = sub_bundle.route_steps or [
            s
            for s in steps
            if s.get("type") in {"ORIGIN", "DESTINATION"}
            or s.get("consignment_id") in ordered_ids
        ]
        gross_billing = round(sum(c.offered_rate for c in consignments), 2)
        detour_km = sub_bundle.detour_km
        detour_cost = sub_bundle.detour_cost
        net_profit = round(gross_billing - detour_cost, 2)
        advance_60_pct = round(gross_billing * 0.60, 2)

    try:
        for seq, c in enumerate(consignments, start=1):
            c.status = ConsignmentStatus.ASSIGNED
            c.assigned_trip_id = trip.id
            c.settlement_status = SettlementStatus.ADVANCE_PAID
            db.add(
                TripAssignment(
                    trip_id=trip.id,
                    consignment_id=c.id,
                    sequence_order=seq,
                    pickup_seq=seq * 2 - 1,
                    dropoff_seq=seq * 2,
                    detour_km=round(detour_km / len(consignments), 2),
                    allocated_revenue_inr=c.offered_rate,
                )
            )

        trip.status = TripStatus.ASSIGNED
        trip.gross_billing_inr = gross_billing
        trip.detour_km = detour_km
        trip.detour_cost_inr = detour_cost
        trip.net_profit_inr = net_profit
        trip.advance_60_pct_inr = advance_60_pct
        trip.route_steps_json = json.dumps(filtered_steps)

        await record_escrow_event(
            db,
            event_type=EscrowEventType.DRIVER_ADVANCE_60,
            amount_inr=advance_60_pct,
            trip_id=trip.id,
            user_id=current_user.id,
            idempotency_key=f"advance-60:trip:{trip.id}",
            metadata={"consignment_ids": ordered_ids},
        )
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise AppError(
            409,
            "CONSIGNMENT_ALREADY_LOCKED",
            "This consignment was accepted by another driver.",
        ) from exc

    for c in consignments:
        await realtime_hub.broadcast_status_change(
            trip_id=trip.id,
            consignment_id=c.id,
            new_status=ConsignmentStatus.ASSIGNED.value,
        )

    return TripAcceptResponse(
        trip_id=trip.id,
        status="ASSIGNED",
        advance_amount=advance_60_pct,
        google_maps_url=_build_google_maps_url(trip, filtered_steps),
    )


@router.post("/{trip_id}/decline", response_model=TripDeclineResponse)
async def decline_trip(
    trip_id: int,
    current_user: User = Depends(require_verified_driver),
    db: AsyncSession = Depends(get_db),
) -> TripDeclineResponse:
    """Decline a matched return trip offer."""
    res = await db.execute(select(ReturnTrip).where(ReturnTrip.id == trip_id))
    trip = res.scalar_one_or_none()
    if trip is None:
        raise AppError(404, "TRIP_NOT_FOUND", "Return trip not found.", {"trip_id": trip_id})
    if trip.driver_id != current_user.id:
        raise AppError(403, "FORBIDDEN", "You do not own this return trip.")
    if trip.status == TripStatus.ASSIGNED:
        raise AppError(
            409,
            "TRIP_ALREADY_ASSIGNED",
            "Cannot decline a trip that has already been accepted.",
        )

    trip.status = TripStatus.DECLINED
    await db.commit()
    return TripDeclineResponse(trip_id=trip.id, status="DECLINED")


@router.post("/{trip_id}/location", response_model=TripLocationResponse)
async def stream_trip_location(
    trip_id: int,
    body: TripLocationRequest,
    current_user: User = Depends(require_roles(UserRole.DRIVER)),
    db: AsyncSession = Depends(get_db),
) -> TripLocationResponse:
    """Ingest driver GPS coordinates into Redis Geo and broadcast over WebSocket."""
    res = await db.execute(select(ReturnTrip).where(ReturnTrip.id == trip_id))
    trip = res.scalar_one_or_none()
    if trip is None:
        raise AppError(404, "TRIP_NOT_FOUND", "Return trip not found.", {"trip_id": trip_id})
    if trip.driver_id != current_user.id:
        raise AppError(403, "FORBIDDEN", "Only the assigned driver can stream GPS for this trip.")
    if trip.status not in {TripStatus.ASSIGNED, TripStatus.IN_PROGRESS}:
        raise AppError(
            400,
            "TRIP_NOT_ACTIVE",
            f"GPS updates are only accepted for active trips (current: {trip.status.value}).",
        )

    await record_trip_location(
        db,
        trip,
        lat=body.lat,
        lon=body.lon,
        speed_kmh=body.speed_kmh,
        heading=body.heading,
    )
    return TripLocationResponse(ok=True)
