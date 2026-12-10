"""Micro-Hub PWA backend routes for parcel scan-in and scan-out (Module 12)."""

from typing import Any, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import require_roles
from app.db.base import ConsignmentStatus, UserRole
from app.db.session import get_db
from app.models.logistics import Consignment, HubScan
from app.models.user import User
from app.services.realtime import realtime_hub

router = APIRouter(prefix="/hub", tags=["Micro-Hub"])


class HubScanRequest(BaseModel):
    """Micro-hub parcel scan-in / scan-out payload."""

    consignment_id: int
    hub_name: str = Field(..., min_length=2, max_length=120)
    scan_type: Literal["SCAN_IN", "SCAN_OUT"]
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lon: float | None = Field(default=None, ge=-180.0, le=180.0)
    notes: str | None = Field(default=None, max_length=255)


@router.post("/scans", status_code=201)
async def create_hub_scan(
    body: HubScanRequest,
    current_user: User = Depends(require_roles(UserRole.HUB_STAFF, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Record a highway micro-hub scan-in or scan-out event."""
    res = await db.execute(
        select(Consignment).where(Consignment.id == body.consignment_id)
    )
    consignment = res.scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")

    if consignment.status in {
        ConsignmentStatus.CANCELLED,
        ConsignmentStatus.SETTLED,
        ConsignmentStatus.EXPIRED,
    }:
        raise AppError(
            400,
            "INVALID_STATE_TRANSITION",
            f"Cannot scan consignment in status {consignment.status.value}.",
        )

    scan = HubScan(
        consignment_id=consignment.id,
        hub_staff_id=current_user.id,
        hub_name=body.hub_name.strip(),
        scan_type=body.scan_type,
        lat=body.lat,
        lon=body.lon,
        notes=body.notes.strip() if body.notes else None,
    )
    db.add(scan)

    if body.scan_type == "SCAN_OUT" and consignment.status == ConsignmentStatus.PICKED_UP:
        consignment.status = ConsignmentStatus.IN_TRANSIT

    await db.commit()
    await db.refresh(scan)

    if consignment.assigned_trip_id is not None:
        await realtime_hub.broadcast_status_change(
            trip_id=consignment.assigned_trip_id,
            consignment_id=consignment.id,
            new_status=consignment.status.value,
        )

    return {
        "id": scan.id,
        "consignment_id": scan.consignment_id,
        "hub_name": scan.hub_name,
        "scan_type": scan.scan_type,
        "consignment_status": consignment.status.value,
        "created_at": scan.created_at.isoformat(),
    }


@router.get("/scans/{consignment_id}")
async def list_hub_scans(
    consignment_id: int,
    _: User = Depends(
        require_roles(UserRole.HUB_STAFF, UserRole.ADMIN, UserRole.SELLER, UserRole.DRIVER)
    ),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """List micro-hub scan events for a consignment."""
    res = await db.execute(
        select(HubScan)
        .where(HubScan.consignment_id == consignment_id)
        .order_by(HubScan.created_at.asc())
    )
    return [
        {
            "id": s.id,
            "consignment_id": s.consignment_id,
            "hub_name": s.hub_name,
            "scan_type": s.scan_type,
            "lat": s.lat,
            "lon": s.lon,
            "notes": s.notes,
            "created_at": s.created_at.isoformat(),
        }
        for s in res.scalars().all()
    ]
