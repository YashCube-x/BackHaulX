"""Driver routes (Module 1: KYC submission)."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import require_roles
from app.db.base import KycStatus, UserRole
from app.db.session import get_db
from app.models.user import DriverProfile, User
from app.schemas.kyc import DriverKycRequest, DriverKycResponse

router = APIRouter(prefix="/drivers", tags=["Drivers"])


@router.post("/kyc", response_model=DriverKycResponse)
async def submit_driver_kyc(
    body: DriverKycRequest,
    current_user: User = Depends(require_roles(UserRole.DRIVER)),
    db: AsyncSession = Depends(get_db),
) -> DriverKycResponse:
    """Submit or resubmit driver DL/RC details for admin KYC review."""
    result = await db.execute(
        select(DriverProfile).where(DriverProfile.user_id == current_user.id)
    )
    profile = result.scalar_one_or_none()
    if profile is None:
        profile = DriverProfile(user_id=current_user.id)
        db.add(profile)

    profile.license_no = body.license_no.strip().upper()
    profile.vehicle_reg = body.vehicle_reg.strip().upper()
    profile.capacity_kg = body.capacity_kg
    profile.capacity_cbm = body.capacity_cbm
    profile.doc_url = body.doc_url.strip()
    profile.kyc_status = KycStatus.PENDING

    await db.commit()
    await db.refresh(profile)
    return DriverKycResponse(kyc_status=profile.kyc_status)
