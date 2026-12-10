"""Admin-only routes (Module 1: KYC & users; Module 10: Control Tower & manual overrides)."""

from datetime import datetime, timezone
import json
import math
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import AppError
from app.core.security import require_roles
from app.db.base import (
    ConsignmentStatus,
    DisputeStatus,
    EscrowEventType,
    KycStatus,
    SettlementStatus,
    TripStatus,
    UserRole,
)
from app.db.session import get_db
from app.models.logistics import (
    AuditLog,
    Consignment,
    DisputeClaim,
    NotificationLog,
    PodRecord,
    ReturnTrip,
    TripAssignment,
)
from app.models.user import DriverProfile, User
from app.schemas.auth import AdminCreateUserRequest, AuthUserSchema
from app.schemas.kyc import AdminDriverKycPatchRequest, AdminDriverKycPatchResponse
from app.services.audit import record_audit_log
from app.services.escrow import record_escrow_event
from app.services.expiration import expire_stale_consignments
from app.services.geo import decode_polyline, downsample_route
from app.services.realtime import realtime_hub
from app.services.trip_sync import recalculate_trip_after_consignment_change
from app.services.uploads import sign_upload_url
from app.services.users import create_user_account
from app.tasks import get_worker_health

router = APIRouter(prefix="/admin", tags=["Admin"])


class AdminReassignRequest(BaseModel):
    """Manual admin consignment reassignment or release request."""

    new_trip_id: int | None = Field(
        default=None,
        description="Target ReturnTrip ID to assign to, or null to release back to CREATED.",
    )
    reason: str = Field(default="Manual Ops override", max_length=255)


@router.post(
    "/users",
    response_model=AuthUserSchema,
    status_code=status.HTTP_201_CREATED,
)
async def admin_create_user(
    body: AdminCreateUserRequest,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> AuthUserSchema:
    """Allow ADMIN to create privileged or internal accounts (ADMIN, HUB_STAFF, CUSTOMER)."""
    user = await create_user_account(
        db,
        name=body.name,
        phone=body.phone,
        email=body.email,
        password=body.password,
        role=body.role,
    )
    record_audit_log(
        db,
        actor=actor,
        action="ADMIN_CREATE_USER",
        target_type="user",
        target_id=user.id,
        details={"email": user.email, "role": user.role.value},
    )
    await db.commit()
    kyc_status = KycStatus.PENDING if user.role == UserRole.DRIVER else None
    return AuthUserSchema(
        id=user.id,
        name=user.name,
        phone=user.phone,
        email=user.email,
        role=user.role,
        kyc_status=kyc_status,
    )


@router.patch(
    "/drivers/{id}/kyc",
    response_model=AdminDriverKycPatchResponse,
)
async def review_driver_kyc(
    id: int,
    body: AdminDriverKycPatchRequest,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> AdminDriverKycPatchResponse:
    """Approve or reject a driver's submitted KYC."""
    result = await db.execute(
        select(User)
        .options(selectinload(User.driver_profile))
        .where(User.id == id, User.role == UserRole.DRIVER)
    )
    driver = result.scalar_one_or_none()
    if driver is None:
        raise AppError(
            404,
            "DRIVER_NOT_FOUND",
            "Driver account not found.",
            {"driver_id": id},
        )

    profile = driver.driver_profile
    if profile is None or not profile.license_no:
        raise AppError(
            400,
            "KYC_NOT_SUBMITTED",
            "Driver has not submitted KYC documents yet.",
            {"driver_id": id},
        )

    prev_status = profile.kyc_status.value
    profile.kyc_status = KycStatus(body.status)
    record_audit_log(
        db,
        actor=actor,
        action="DRIVER_KYC_DECISION",
        target_type="driver",
        target_id=driver.id,
        details={"from": prev_status, "to": profile.kyc_status.value},
    )
    await db.commit()
    return AdminDriverKycPatchResponse(
        driver_id=driver.id,
        kyc_status=profile.kyc_status,
    )


@router.get("/drivers")
async def list_drivers_for_kyc(
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """List all drivers and KYC statuses for the Control Tower queue."""
    res = await db.execute(
        select(User)
        .options(selectinload(User.driver_profile))
        .where(User.role == UserRole.DRIVER)
        .order_by(User.created_at.desc())
    )
    items: list[dict[str, Any]] = []
    for driver in res.scalars().all():
        prof = driver.driver_profile
        items.append(
            {
                "driver_id": driver.id,
                "name": driver.name,
                "phone": driver.phone,
                "email": driver.email,
                "kyc_status": (prof.kyc_status if prof else KycStatus.PENDING).value,
                "license_no": prof.license_no if prof else None,
                "vehicle_reg": prof.vehicle_reg if prof else None,
                "vehicle_model": prof.vehicle_model if prof else None,
                "capacity_kg": prof.capacity_kg if prof else None,
                "capacity_cbm": prof.capacity_cbm if prof else 36.0,
                "reliability_score": prof.reliability_score if prof else 5.0,
                "rating_count": prof.rating_count if prof else 0,
                "completed_trips_count": prof.completed_trips_count if prof else 0,
                "doc_url": sign_upload_url(prof.doc_url) if prof else None,
            }
        )
    return items


def _corridor_buffer_geojson(
    points: list[tuple[float, float]], buffer_meters: int
) -> dict[str, Any] | None:
    """Build an approximate GeoJSON corridor polygon around polyline points for Control Tower map."""
    if len(points) < 2:
        return None
    d_deg = buffer_meters / 111_320.0
    left_side: list[list[float]] = []
    right_side: list[list[float]] = []
    for idx, (lat, lon) in enumerate(points):
        nxt = points[min(len(points) - 1, idx + 1)]
        prv = points[max(0, idx - 1)]
        dy = nxt[0] - prv[0]
        dx = (nxt[1] - prv[1]) * max(0.2, math.cos(math.radians(lat)))
        norm = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / norm, dx / norm
        lon_scale = d_deg / max(0.2, math.cos(math.radians(lat)))
        left_side.append([round(lon + nx * lon_scale, 5), round(lat + ny * d_deg, 5)])
        right_side.append([round(lon - nx * lon_scale, 5), round(lat - ny * d_deg, 5)])
    ring = left_side + list(reversed(right_side)) + [left_side[0]]
    return {"type": "Polygon", "coordinates": [ring]}


@router.get("/control-tower")
async def get_control_tower_snapshot(
    limit: int = Query(default=100, ge=1, le=500),
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Return active corridors, GeoJSON routes/buffers, consignments, and platform economics."""
    total_consignments = int(
        (await db.execute(select(func.count(Consignment.id)))).scalar_one() or 0
    )
    total_savings_raw = (
        await db.execute(
            select(func.coalesce(func.sum(Consignment.market_rate_inr - Consignment.offered_rate), 0.0))
        )
    ).scalar_one()
    active_trips_count = int(
        (
            await db.execute(
                select(func.count(ReturnTrip.id)).where(
                    ReturnTrip.status.in_(
                        [TripStatus.MATCHED, TripStatus.ASSIGNED, TripStatus.IN_PROGRESS]
                    )
                )
            )
        ).scalar_one()
        or 0
    )
    totals_row = (
        await db.execute(
            select(
                func.coalesce(func.sum(ReturnTrip.gross_billing_inr), 0.0),
                func.coalesce(func.sum(ReturnTrip.net_profit_inr), 0.0),
            ).where(ReturnTrip.status != TripStatus.DECLINED)
        )
    ).one()

    trips_res = await db.execute(
        select(ReturnTrip).order_by(ReturnTrip.created_at.desc()).limit(limit)
    )
    cons_res = await db.execute(
        select(Consignment).order_by(Consignment.created_at.desc()).limit(limit)
    )
    trips = list(trips_res.scalars().all())
    consignments = list(cons_res.scalars().all())
    shipper_ids = {c.shipper_id for c in consignments}
    shipper_names: dict[int, str] = {}
    if shipper_ids:
        shipper_rows = await db.execute(
            select(User.id, User.name).where(User.id.in_(shipper_ids))
        )
        shipper_names = {uid: uname for uid, uname in shipper_rows.all()}

    live_map = await realtime_hub.get_trip_locations_batch([t.id for t in trips])

    trip_features: list[dict[str, Any]] = []
    for t in trips:
        raw_pts = decode_polyline(t.route_polyline or "") or [
            (t.origin_lat, t.origin_lon),
            (t.dest_lat, t.dest_lon),
        ]
        pts = downsample_route(raw_pts, max_points=120)
        live = live_map.get(t.id)
        last_lat = live["lat"] if live else t.last_lat
        last_lon = live["lon"] if live else t.last_lon
        trip_features.append(
            {
                "trip_id": t.id,
                "driver_id": t.driver_id,
                "status": t.status.value,
                "origin_name": t.origin_name,
                "dest_name": t.dest_name,
                "buffer_meters": t.buffer_meters,
                "gross_billing_inr": t.gross_billing_inr,
                "detour_cost_inr": t.detour_cost_inr,
                "net_profit_inr": t.net_profit_inr,
                "last_lat": last_lat,
                "last_lon": last_lon,
                "eta_minutes": t.eta_minutes,
                "route_geojson": {
                    "type": "LineString",
                    "coordinates": [[round(lon, 5), round(lat, 5)] for lat, lon in pts],
                },
                "buffer_geojson": _corridor_buffer_geojson(pts, t.buffer_meters),
            }
        )

    total_savings = round(max(0.0, float(total_savings_raw or 0.0)), 2)
    total_gross = round(float(totals_row[0] or 0.0), 2)
    total_driver_profit = round(float(totals_row[1] or 0.0), 2)

    return {
        "metrics": {
            "total_consignments": total_consignments,
            "active_trips": active_trips_count,
            "total_gross_billing_inr": total_gross,
            "total_shipper_savings_inr": total_savings,
            "total_driver_profit_inr": total_driver_profit,
        },
        "trips": trip_features,
        "consignments": [
            {
                "id": c.id,
                "tracking_code": c.tracking_code,
                "title": c.title,
                "status": c.status.value,
                "weight_kg": c.weight_kg,
                "volume_cbm": c.volume_cbm,
                "cargo_category": c.cargo_category.value,
                "settlement_status": c.settlement_status.value,
                "offered_rate": c.offered_rate,
                "assigned_trip_id": c.assigned_trip_id,
                "pickup_name": c.pickup_name,
                "pickup_lat": c.pickup_lat,
                "pickup_lon": c.pickup_lon,
                "dropoff_name": c.dropoff_name,
                "dropoff_lat": c.dropoff_lat,
                "dropoff_lon": c.dropoff_lon,
                "otp_failed_attempts": c.otp_failed_attempts,
                "shipper_name": shipper_names.get(c.shipper_id),
            }
            for c in consignments
        ],
    }


@router.post("/consignments/{id}/reassign")
async def admin_reassign_consignment(
    id: int,
    body: AdminReassignRequest,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Manually release or reassign a consignment to another trip."""
    is_pg = db.bind is not None and db.bind.dialect.name == "postgresql"
    stmt = select(Consignment).where(Consignment.id == id)
    if is_pg:
        stmt = stmt.with_for_update()
    res = await db.execute(stmt)
    consignment = res.scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")
    if consignment.status in {
        ConsignmentStatus.DELIVERED,
        ConsignmentStatus.SETTLED,
        ConsignmentStatus.CANCELLED,
        ConsignmentStatus.EXPIRED,
    }:
        raise AppError(
            400,
            "INVALID_STATE_TRANSITION",
            "Delivered, settled, cancelled, or expired consignments cannot be reassigned.",
        )

    old_trip_id = consignment.assigned_trip_id
    await db.execute(
        delete(TripAssignment).where(TripAssignment.consignment_id == consignment.id)
    )

    if body.new_trip_id is None:
        consignment.assigned_trip_id = None
        consignment.status = ConsignmentStatus.CREATED
        consignment.settlement_status = SettlementStatus.PENDING
    else:
        t_stmt = select(ReturnTrip).where(ReturnTrip.id == body.new_trip_id)
        if is_pg:
            t_stmt = t_stmt.with_for_update()
        new_trip = (await db.execute(t_stmt)).scalar_one_or_none()
        if new_trip is None:
            raise AppError(404, "TRIP_NOT_FOUND", "Target trip not found.")
        if new_trip.status not in {
            TripStatus.MATCHED,
            TripStatus.ASSIGNED,
            TripStatus.IN_PROGRESS,
        }:
            raise AppError(
                409,
                "TRIP_NOT_AVAILABLE",
                f"Cannot assign consignment to trip in status {new_trip.status.value}.",
            )
        existing_res = await db.execute(
            select(Consignment).where(
                Consignment.assigned_trip_id == new_trip.id,
                Consignment.id != consignment.id,
            )
        )
        used_kg = sum(c.weight_kg for c in existing_res.scalars().all())
        if used_kg + consignment.weight_kg > new_trip.vehicle_capacity_kg:
            raise AppError(
                400,
                "CAPACITY_EXCEEDED",
                "Target trip does not have enough capacity for this consignment.",
            )
        consignment.assigned_trip_id = new_trip.id
        consignment.status = ConsignmentStatus.ASSIGNED
        consignment.settlement_status = SettlementStatus.ADVANCE_PAID
        if new_trip.status == TripStatus.MATCHED:
            new_trip.status = TripStatus.ASSIGNED
        db.add(
            TripAssignment(
                trip_id=new_trip.id,
                consignment_id=consignment.id,
                sequence_order=1,
                allocated_revenue_inr=consignment.offered_rate,
            )
        )
        await db.flush()
        await recalculate_trip_after_consignment_change(db, new_trip)

    if old_trip_id is not None and old_trip_id != body.new_trip_id:
        old_stmt = select(ReturnTrip).where(ReturnTrip.id == old_trip_id)
        if is_pg:
            old_stmt = old_stmt.with_for_update()
        old_trip = (await db.execute(old_stmt)).scalar_one_or_none()
        if old_trip is not None:
            await recalculate_trip_after_consignment_change(db, old_trip)

    record_audit_log(
        db,
        actor=actor,
        action="CONSIGNMENT_REASSIGN",
        target_type="consignment",
        target_id=consignment.id,
        details={
            "old_trip_id": old_trip_id,
            "new_trip_id": consignment.assigned_trip_id,
            "reason": body.reason,
        },
    )
    await db.commit()
    for notify_trip_id in {tid for tid in (old_trip_id, consignment.assigned_trip_id) if tid is not None}:
        await realtime_hub.broadcast_status_change(
            trip_id=notify_trip_id,
            consignment_id=consignment.id,
            new_status=consignment.status.value,
        )
    return {
        "consignment_id": consignment.id,
        "status": consignment.status.value,
        "assigned_trip_id": consignment.assigned_trip_id,
        "reason": body.reason,
    }


@router.post("/consignments/{id}/reset-otp-lock")
async def admin_reset_otp_lock(
    id: int,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Reset OTP failed attempt lockout counter for a consignment."""
    res = await db.execute(select(Consignment).where(Consignment.id == id))
    consignment = res.scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")
    consignment.otp_failed_attempts = 0
    record_audit_log(
        db,
        actor=actor,
        action="OTP_LOCK_RESET",
        target_type="consignment",
        target_id=consignment.id,
        details={"otp_failed_attempts": 0},
    )
    await db.commit()
    return {"consignment_id": consignment.id, "otp_failed_attempts": 0}


@router.post("/consignments/expire-stale")
async def admin_expire_stale_consignments(
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Expire overdue unassigned consignments and issue idempotent escrow refunds."""
    expired_ids = await expire_stale_consignments(db)
    return {"expired_count": len(expired_ids), "expired_ids": expired_ids}


@router.post("/consignments/{id}/geofence-override")
async def admin_issue_geofence_override(
    id: int,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Issue a fallback geofence override code when GPS drift blocks pickup/dropoff."""
    res = await db.execute(select(Consignment).where(Consignment.id == id))
    consignment = res.scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")
    code = secrets.token_hex(3).upper()
    consignment.geofence_override_code = code
    record_audit_log(
        db,
        actor=actor,
        action="GEOFENCE_OVERRIDE_ISSUED",
        target_type="consignment",
        target_id=consignment.id,
        details={"tracking_code": consignment.tracking_code},
    )
    await db.commit()
    return {"consignment_id": consignment.id, "override_code": code}


class AdminDisputeResolveRequest(BaseModel):
    """Admin dispute review or settlement resolution payload."""

    status: DisputeStatus
    resolution_notes: str = Field(..., min_length=3, max_length=1000)


@router.get("/disputes")
async def admin_list_disputes(
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """List all dispute claims with consignment, shipper, and e-PoD context."""
    claims = list(
        (
            await db.execute(select(DisputeClaim).order_by(DisputeClaim.created_at.desc()))
        )
        .scalars()
        .all()
    )
    if not claims:
        return []

    cons_ids = {c.consignment_id for c in claims}
    user_ids = {c.raised_by_user_id for c in claims}
    cons_map = {
        c.id: c
        for c in (
            await db.execute(select(Consignment).where(Consignment.id.in_(cons_ids)))
        )
        .scalars()
        .all()
    }
    pod_map = {
        p.consignment_id: p
        for p in (
            await db.execute(select(PodRecord).where(PodRecord.consignment_id.in_(cons_ids)))
        )
        .scalars()
        .all()
    }
    users_map = {
        u.id: u.name
        for u in (await db.execute(select(User).where(User.id.in_(user_ids))))
        .scalars()
        .all()
    }

    out: list[dict[str, Any]] = []
    for cl in claims:
        cons = cons_map.get(cl.consignment_id)
        pod = pod_map.get(cl.consignment_id)
        out.append(
            {
                "id": cl.id,
                "consignment_id": cl.consignment_id,
                "tracking_code": cons.tracking_code if cons else None,
                "consignment_title": cons.title if cons else None,
                "offered_rate": cons.offered_rate if cons else None,
                "settlement_status": cons.settlement_status.value if cons else None,
                "trip_id": cl.trip_id,
                "raised_by_name": users_map.get(cl.raised_by_user_id),
                "reason": cl.reason.value,
                "description": cl.description,
                "evidence_url": sign_upload_url(cl.evidence_url) if cl.evidence_url else None,
                "pod_photo_url": (
                    sign_upload_url(pod.pod_photo_url) if pod and pod.pod_photo_url else None
                ),
                "status": cl.status.value,
                "resolution_notes": cl.resolution_notes,
                "created_at": cl.created_at.isoformat(),
                "resolved_at": cl.resolved_at.isoformat() if cl.resolved_at else None,
            }
        )
    return out


@router.patch("/disputes/{id}")
async def admin_resolve_dispute(
    id: int,
    body: AdminDisputeResolveRequest,
    actor: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Adjudicate a dispute claim, releasing or refunding held escrow."""
    claim = (
        await db.execute(select(DisputeClaim).where(DisputeClaim.id == id))
    ).scalar_one_or_none()
    if claim is None:
        raise AppError(404, "DISPUTE_NOT_FOUND", "Dispute claim not found.")

    if claim.status in {DisputeStatus.RESOLVED_REFUND, DisputeStatus.RESOLVED_RELEASE}:
        raise AppError(409, "DISPUTE_ALREADY_RESOLVED", "Dispute has already been resolved.")

    consignment = (
        await db.execute(select(Consignment).where(Consignment.id == claim.consignment_id))
    ).scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")

    claim.status = body.status
    claim.resolution_notes = body.resolution_notes.strip()
    claim.resolved_by_admin_id = actor.id
    if body.status in {DisputeStatus.RESOLVED_REFUND, DisputeStatus.RESOLVED_RELEASE}:
        claim.resolved_at = datetime.now(timezone.utc)

    driver_id: int | None = None
    if consignment.assigned_trip_id is not None:
        trip = (
            await db.execute(
                select(ReturnTrip).where(ReturnTrip.id == consignment.assigned_trip_id)
            )
        ).scalar_one_or_none()
        if trip is not None:
            driver_id = trip.driver_id

    if body.status == DisputeStatus.RESOLVED_REFUND:
        consignment.settlement_status = SettlementStatus.PENDING
        await record_escrow_event(
            db,
            event_type=EscrowEventType.REFUND,
            amount_inr=consignment.offered_rate,
            consignment_id=consignment.id,
            trip_id=consignment.assigned_trip_id,
            user_id=consignment.shipper_id,
            idempotency_key=f"dispute-refund:consignment:{consignment.id}",
            metadata={"dispute_id": claim.id},
        )
        if driver_id is not None:
            prof = (
                await db.execute(
                    select(DriverProfile).where(DriverProfile.user_id == driver_id)
                )
            ).scalar_one_or_none()
            if prof is not None:
                prof.reliability_score = round(max(1.0, prof.reliability_score - 0.2), 2)
    elif body.status == DisputeStatus.RESOLVED_RELEASE:
        consignment.settlement_status = SettlementStatus.SETTLED
        if driver_id is not None:
            await record_escrow_event(
                db,
                event_type=EscrowEventType.DRIVER_SETTLEMENT_40,
                amount_inr=round(consignment.offered_rate * 0.4, 2),
                consignment_id=consignment.id,
                trip_id=consignment.assigned_trip_id,
                user_id=driver_id,
                idempotency_key=f"settlement-40:consignment:{consignment.id}",
                metadata={"dispute_id": claim.id, "resolved": "RELEASE"},
            )

    record_audit_log(
        db,
        actor=actor,
        action="DISPUTE_RESOLVE",
        target_type="dispute",
        target_id=claim.id,
        details={
            "consignment_id": consignment.id,
            "status": body.status.value,
            "notes": claim.resolution_notes,
        },
    )
    await db.commit()
    return {
        "id": claim.id,
        "status": claim.status.value,
        "settlement_status": consignment.settlement_status.value,
        "resolution_notes": claim.resolution_notes,
    }


@router.get("/audit-logs")
async def admin_list_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """Return immutable audit log entries (newest first)."""
    rows = list(
        (
            await db.execute(
                select(AuditLog).order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(limit)
            )
        )
        .scalars()
        .all()
    )
    actor_ids = {r.actor_user_id for r in rows if r.actor_user_id is not None}
    actor_names = (
        {
            u.id: u.name
            for u in (await db.execute(select(User).where(User.id.in_(actor_ids)))).scalars().all()
        }
        if actor_ids
        else {}
    )
    return [
        {
            "id": r.id,
            "actor_user_id": r.actor_user_id,
            "actor_name": actor_names.get(r.actor_user_id) if r.actor_user_id else "System",
            "actor_role": r.actor_role,
            "action": r.action,
            "target_type": r.target_type,
            "target_id": r.target_id,
            "details": json.loads(r.details_json or "{}"),
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/worker-health")
async def admin_worker_health(
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> dict[str, Any]:
    """Return Celery worker, registered tasks, and Beat schedule snapshot."""
    return get_worker_health()


@router.get("/notifications")
async def admin_list_notifications(
    limit: int = 100,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """Return outbound WhatsApp/SMS notification delivery & failure audit log."""
    safe_limit = max(1, min(limit, 500))
    res = await db.execute(
        select(NotificationLog)
        .order_by(NotificationLog.created_at.desc(), NotificationLog.id.desc())
        .limit(safe_limit)
    )
    return [
        {
            "id": n.id,
            "consignment_id": n.consignment_id,
            "channel": n.channel,
            "template": n.template,
            "recipient": n.recipient,
            "status": n.status,
            "attempts": n.attempts,
            "provider": n.provider,
            "error_message": n.error_message,
            "created_at": n.created_at.isoformat(),
        }
        for n in res.scalars().all()
    ]
