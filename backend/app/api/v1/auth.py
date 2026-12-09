"""Authentication routes: public registration and login."""

from fastapi import APIRouter, Depends, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import AppError
from app.core.security import (
    create_access_token,
    create_refresh_token,
    normalize_phone,
    verify_password,
)
from app.db.base import UserRole
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthUserSchema,
    LoginRequest,
    LoginResponse,
    RegisterRequest,
    RegisterResponse,
)
from app.services.users import create_user_account

router = APIRouter(prefix="/auth", tags=["Auth"])

PUBLIC_REGISTER_ROLES = {UserRole.SELLER, UserRole.DRIVER}


@router.post(
    "/register",
    response_model=RegisterResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(
    body: RegisterRequest,
    db: AsyncSession = Depends(get_db),
) -> RegisterResponse:
    """Register a public SELLER or DRIVER account."""
    if body.role not in PUBLIC_REGISTER_ROLES:
        raise AppError(
            403,
            "ROLE_NOT_ALLOWED",
            "Public registration is only allowed for SELLER and DRIVER accounts.",
            {"role": body.role.value},
        )

    user = await create_user_account(
        db,
        name=body.name,
        phone=body.phone,
        email=body.email,
        password=body.password,
        role=body.role,
    )
    token = create_access_token(user.id, user.role)
    return RegisterResponse(
        user_id=user.id,
        role=user.role,
        access_token=token,
    )


@router.post("/login", response_model=LoginResponse)
async def login(
    body: LoginRequest,
    db: AsyncSession = Depends(get_db),
) -> LoginResponse:
    """Authenticate by email or phone and return access/refresh tokens."""
    identifier = body.phone_or_email.strip()
    email_key = identifier.lower()
    phone_key = normalize_phone(identifier)

    result = await db.execute(
        select(User)
        .options(selectinload(User.driver_profile))
        .where(
            or_(
                User.email == email_key,
                User.phone_normalized == phone_key,
            )
        )
    )
    user = result.scalar_one_or_none()
    if user is None or not verify_password(body.password, user.password_hash):
        raise AppError(
            401,
            "INVALID_CREDENTIALS",
            "Incorrect phone/email or password.",
        )

    kyc_status = (
        user.driver_profile.kyc_status
        if user.role == UserRole.DRIVER and user.driver_profile is not None
        else None
    )
    return LoginResponse(
        access_token=create_access_token(user.id, user.role),
        refresh_token=create_refresh_token(user.id, user.role),
        user=AuthUserSchema(
            id=user.id,
            name=user.name,
            phone=user.phone,
            email=user.email,
            role=user.role,
            kyc_status=kyc_status,
        ),
    )
