"""Authentication routes: public registration and login."""

from fastapi import APIRouter, Depends, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import AppError
from app.core.security import (
    bearer_scheme,
    create_access_token,
    create_refresh_token,
    decode_access_token,
    decode_refresh_token,
    get_current_user,
    is_token_revoked,
    normalize_phone,
    revoke_token_jti,
    verify_password,
)
from app.db.base import UserRole
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthUserSchema,
    LoginRequest,
    LoginResponse,
    LogoutRequest,
    RefreshRequest,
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


def _to_auth_user_schema(user: User) -> AuthUserSchema:
    kyc_status = (
        user.driver_profile.kyc_status
        if user.role == UserRole.DRIVER and user.driver_profile is not None
        else None
    )
    return AuthUserSchema(
        id=user.id,
        name=user.name,
        phone=user.phone,
        email=user.email,
        role=user.role,
        kyc_status=kyc_status,
    )


@router.get("/me", response_model=AuthUserSchema)
async def get_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AuthUserSchema:
    """Return the authenticated user's latest profile and KYC status."""
    result = await db.execute(
        select(User)
        .options(selectinload(User.driver_profile))
        .where(User.id == current_user.id)
    )
    user = result.scalar_one()
    return _to_auth_user_schema(user)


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

    return LoginResponse(
        access_token=create_access_token(user.id, user.role),
        refresh_token=create_refresh_token(user.id, user.role),
        user=_to_auth_user_schema(user),
    )


@router.post("/refresh", response_model=LoginResponse)
async def refresh_session(
    body: RefreshRequest,
    db: AsyncSession = Depends(get_db),
) -> LoginResponse:
    """Exchange a valid, unrevoked refresh token for fresh rotated tokens."""
    payload = decode_refresh_token(body.refresh_token)
    if await is_token_revoked(payload.get("jti")):
        raise AppError(401, "TOKEN_REVOKED", "Refresh token has been revoked.")

    try:
        user_id = int(payload["sub"])
    except (TypeError, ValueError) as exc:
        raise AppError(401, "INVALID_TOKEN", "Invalid token subject.") from exc

    result = await db.execute(
        select(User)
        .options(selectinload(User.driver_profile))
        .where(User.id == user_id)
    )
    user = result.scalar_one_or_none()
    if user is None or payload.get("role") != user.role.value:
        raise AppError(401, "UNAUTHORIZED", "User account no longer valid.")

    await revoke_token_jti(payload.get("jti"))
    return LoginResponse(
        access_token=create_access_token(user.id, user.role),
        refresh_token=create_refresh_token(user.id, user.role),
        user=_to_auth_user_schema(user),
    )


@router.post("/logout")
async def logout(
    body: LogoutRequest | None = None,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, bool]:
    """Revoke current access token (and optional refresh token) on logout."""
    if credentials and credentials.credentials:
        try:
            payload = decode_access_token(credentials.credentials)
            await revoke_token_jti(payload.get("jti"), ttl_seconds=3600)
        except AppError:
            pass
    if body and body.refresh_token:
        try:
            r_payload = decode_refresh_token(body.refresh_token)
            await revoke_token_jti(r_payload.get("jti"))
        except AppError:
            pass
    return {"ok": True}
