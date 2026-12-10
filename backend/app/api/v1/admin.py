"""Admin-only routes (Module 1: KYC & users; Module 10: Control Tower & manual overrides)."""

import math
from typing import Any

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import AppError
from app.core.security import require_roles
from app.db.base import ConsignmentStatus, KycStatus, TripStatus, UserRole
from app.db.session import get_db
from app.models.logistics import Consignment, ReturnTrip, TripAssignment
from app.models.user import DriverProfile, User
from app.schemas.auth import AdminCreateUserRequest, AuthUserSchema
from app.schemas.kyc import AdminDriverKycPatchRequest, AdminDriverKycPatchResponse
from app.services.expiration import expire_stale_consignments
from app.services.geo import decode_polyline
from app.services.realtime import realtime_hub
from app.services.users import create_user_account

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
    _: User = Depends(require_roles(UserRole.ADMIN)),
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
    _: User = Depends(require_roles(UserRole.ADMIN)),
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

    profile.kyc_status = KycStatus(body.status)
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
                "doc_url": prof.doc_url if prof else None,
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
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Return active corridors, GeoJSON routes/buffers, consignments, and platform economics."""
    trips_res = await db.execute(select(ReturnTrip).order_by(ReturnTrip.created_at.desc()))
    cons_res = await db.execute(select(Consignment).order_by(Consignment.created_at.desc()))
    trips = list(trips_res.scalars().all())
    consignments = list(cons_res.scalars().all())

    trip_features: list[dict[str, Any]] = []
    for t in trips:
        pts = decode_polyline(t.route_polyline or "") or [
            (t.origin_lat, t.origin_lon),
            (t.dest_lat, t.dest_lon),
        ]
        live = await realtime_hub.get_trip_location(t.id)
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

    total_savings = round(
        sum(max(0.0, c.market_rate_inr - c.offered_rate) for c in consignments), 2
    )
    total_gross = round(
        sum(t.gross_billing_inr for t in trips if t.status != TripStatus.DECLINED), 2
    )
    total_driver_profit = round(
        sum(t.net_profit_inr for t in trips if t.status != TripStatus.DECLINED), 2
    )

    return {
        "metrics": {
            "total_consignments": len(consignments),
            "active_trips": sum(
                1
                for t in trips
                if t.status in {TripStatus.MATCHED, TripStatus.ASSIGNED, TripStatus.IN_PROGRESS}
            ),
            "total_gross_billing_inr": total_gross,
            "total_shipper_savings_inr": total_savings,
            "total_driver_profit_inr": total_driver_profit,
        },
        "trips": trip_features,
        "consignments": [
            {
                "id": c.id,
                "title": c.title,
                "status": c.status.value,
                "weight_kg": c.weight_kg,
                "offered_rate": c.offered_rate,
                "assigned_trip_id": c.assigned_trip_id,
                "pickup_name": c.pickup_name,
                "pickup_lat": c.pickup_lat,
                "pickup_lon": c.pickup_lon,
                "dropoff_name": c.dropoff_name,
                "dropoff_lat": c.dropoff_lat,
                "dropoff_lon": c.dropoff_lon,
                "otp_failed_attempts": c.otp_failed_attempts,
            }
            for c in consignments
        ],
    }


@router.post("/consignments/{id}/reassign")
async def admin_reassign_consignment(
    id: int,
    body: AdminReassignRequest,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Manually release or reassign a consignment to another trip."""
    res = await db.execute(select(Consignment).where(Consignment.id == id))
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

    await db.execute(
        delete(TripAssignment).where(TripAssignment.consignment_id == consignment.id)
    )

    if body.new_trip_id is None:
        consignment.assigned_trip_id = None
        consignment.status = ConsignmentStatus.CREATED
    else:
        trip_res = await db.execute(
            select(ReturnTrip).where(ReturnTrip.id == body.new_trip_id)
        )
        new_trip = trip_res.scalar_one_or_none()
        if new_trip is None:
            raise AppError(404, "TRIP_NOT_FOUND", "Target trip not found.")
        consignment.assigned_trip_id = new_trip.id
        consignment.status = ConsignmentStatus.ASSIGNED
        db.add(
            TripAssignment(
                trip_id=new_trip.id,
                consignment_id=consignment.id,
                sequence_order=1,
                allocated_revenue_inr=consignment.offered_rate,
            )
        )

    await db.commit()
    return {
        "consignment_id": consignment.id,
        "status": consignment.status.value,
        "assigned_trip_id": consignment.assigned_trip_id,
        "reason": body.reason,
    }


@router.post("/consignments/{id}/reset-otp-lock")
async def admin_reset_otp_lock(
    id: int,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Reset OTP failed attempt lockout counter for a consignment."""
    res = await db.execute(select(Consignment).where(Consignment.id == id))
    consignment = res.scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")
    consignment.otp_failed_attempts = 0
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
