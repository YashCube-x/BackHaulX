"""Shipper/customer dispute & damage claim routes with escrow hold."""

from typing import Any
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import require_roles
from app.db.base import (
    ConsignmentStatus,
    DisputeReason,
    DisputeStatus,
    SettlementStatus,
    UserRole,
)
from app.db.session import get_db
from app.models.logistics import Consignment, DisputeClaim
from app.models.user import User
from app.services.uploads import sign_upload_url

router = APIRouter(prefix="/disputes", tags=["Disputes"])

_DISPUTABLE_STATUSES = {
    ConsignmentStatus.PICKED_UP,
    ConsignmentStatus.IN_TRANSIT,
    ConsignmentStatus.DELIVERED,
    ConsignmentStatus.SETTLED,
}


class CreateDisputeRequest(BaseModel):
    """Raise a damage, shortage, or delay dispute on a consignment."""

    consignment_id: int = Field(..., gt=0)
    reason: DisputeReason
    description: str = Field(..., min_length=5, max_length=2000)
    evidence_url: str | None = Field(default=None, max_length=512)


def _validate_optional_url(url: str | None) -> str | None:
    if url is None:
        return None
    clean = url.strip()
    if not clean:
        return None
    if clean.startswith("/uploads/"):
        return clean
    parsed = urlparse(clean)
    if parsed.scheme in {"http", "https"} and bool(parsed.netloc):
        return clean
    raise AppError(
        422,
        "INVALID_EVIDENCE_URL",
        "evidence_url must be a valid /uploads/... path or http(s) URL.",
    )


def _to_dispute_dict(d: DisputeClaim) -> dict[str, Any]:
    return {
        "id": d.id,
        "consignment_id": d.consignment_id,
        "trip_id": d.trip_id,
        "raised_by_user_id": d.raised_by_user_id,
        "reason": d.reason.value,
        "description": d.description,
        "evidence_url": sign_upload_url(d.evidence_url) if d.evidence_url else None,
        "status": d.status.value,
        "resolution_notes": d.resolution_notes,
        "created_at": d.created_at.isoformat(),
        "resolved_at": d.resolved_at.isoformat() if d.resolved_at else None,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_dispute(
    body: CreateDisputeRequest,
    current_user: User = Depends(
        require_roles(UserRole.SELLER, UserRole.CUSTOMER, UserRole.ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Raise a dispute claim on a consignment and place unsettled escrow on hold."""
    cons_res = await db.execute(
        select(Consignment).where(Consignment.id == body.consignment_id)
    )
    consignment = cons_res.scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")

    if current_user.role != UserRole.ADMIN and consignment.shipper_id != current_user.id:
        raise AppError(403, "FORBIDDEN", "You can only raise disputes for your own consignments.")

    if consignment.status not in _DISPUTABLE_STATUSES:
        raise AppError(
            400,
            "DISPUTE_NOT_ALLOWED",
            f"Disputes can only be raised after pickup (current status: {consignment.status.value}).",
        )

    existing = (
        await db.execute(
            select(DisputeClaim).where(
                DisputeClaim.consignment_id == consignment.id,
                DisputeClaim.status.in_([DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW]),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise AppError(
            409,
            "DISPUTE_ALREADY_OPEN",
            "An active dispute already exists for this consignment.",
            {"dispute_id": existing.id},
        )

    evidence = _validate_optional_url(body.evidence_url)
    claim = DisputeClaim(
        consignment_id=consignment.id,
        trip_id=consignment.assigned_trip_id,
        raised_by_user_id=current_user.id,
        reason=body.reason,
        description=body.description.strip(),
        evidence_url=evidence,
        status=DisputeStatus.OPEN,
    )
    db.add(claim)
    if consignment.settlement_status != SettlementStatus.SETTLED:
        consignment.settlement_status = SettlementStatus.ON_HOLD

    await db.commit()
    await db.refresh(claim)
    return _to_dispute_dict(claim)


@router.get("/my")
async def list_my_disputes(
    current_user: User = Depends(
        require_roles(UserRole.SELLER, UserRole.CUSTOMER, UserRole.ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """List disputes raised by the authenticated shipper/customer."""
    stmt = select(DisputeClaim).order_by(DisputeClaim.created_at.desc())
    if current_user.role != UserRole.ADMIN:
        stmt = stmt.where(DisputeClaim.raised_by_user_id == current_user.id)
    res = await db.execute(stmt)
    return [_to_dispute_dict(row) for row in res.scalars().all()]
