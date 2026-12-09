"""Admin-only routes (Module 1: driver KYC review & staff/customer user creation)."""

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import AppError
from app.core.security import require_roles
from app.db.base import KycStatus, UserRole
from app.db.session import get_db
from app.models.user import DriverProfile, User
from app.schemas.auth import AdminCreateUserRequest, AuthUserSchema
from app.schemas.kyc import AdminDriverKycPatchRequest, AdminDriverKycPatchResponse
from app.services.users import create_user_account

router = APIRouter(prefix="/admin", tags=["Admin"])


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
