"""Authentication routes: public registration and login."""

from fastapi import APIRouter, Body, Depends, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import AppError
from app.core.security import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    bearer_scheme,
    clear_auth_cookies,
    create_access_token,
    create_refresh_token,
    decode_access_token,
    decode_refresh_token,
    get_current_user,
    is_token_revoked,
    normalize_phone,
    revoke_token_jti,
    set_auth_cookies,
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
    request: Request,
    response: Response,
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
    if request.headers.get("X-Auth-Mode", "").lower() == "cookie":
        refresh = create_refresh_token(user.id, user.role)
        set_auth_cookies(response, token, refresh)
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
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> LoginResponse:
    """Authenticate by email or phone and return access/refresh tokens (+ optional HttpOnly cookies)."""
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

    access_token = create_access_token(user.id, user.role)
    refresh_token = create_refresh_token(user.id, user.role)
    if request.headers.get("X-Auth-Mode", "").lower() == "cookie":
        set_auth_cookies(response, access_token, refresh_token)
    return LoginResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user=_to_auth_user_schema(user),
    )


@router.post("/refresh", response_model=LoginResponse)
async def refresh_session(
    request: Request,
    response: Response,
    body: RefreshRequest | None = Body(default=None),
    db: AsyncSession = Depends(get_db),
) -> LoginResponse:
    """Exchange a valid, unrevoked refresh token (body or HttpOnly cookie) for fresh tokens."""
    cookie_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    raw_refresh = (body.refresh_token if body else None) or cookie_refresh
    if not raw_refresh:
        raise AppError(401, "UNAUTHORIZED", "Refresh token is required.")

    payload = decode_refresh_token(raw_refresh)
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
    new_access = create_access_token(user.id, user.role)
    new_refresh = create_refresh_token(user.id, user.role)
    if cookie_refresh or request.headers.get("X-Auth-Mode", "").lower() == "cookie":
        set_auth_cookies(response, new_access, new_refresh)
    return LoginResponse(
        access_token=new_access,
        refresh_token=new_refresh,
        user=_to_auth_user_schema(user),
    )


@router.post("/logout")
async def logout(
    request: Request,
    response: Response,
    body: LogoutRequest | None = None,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, bool]:
    """Revoke current access/refresh tokens (Bearer/body or cookies) and clear cookies."""
    raw_access = (
        credentials.credentials
        if credentials and credentials.credentials
        else request.cookies.get(ACCESS_COOKIE_NAME)
    )
    if raw_access:
        try:
            payload = decode_access_token(raw_access)
            await revoke_token_jti(payload.get("jti"), ttl_seconds=3600)
        except AppError:
            pass
    raw_refresh = (body.refresh_token if body else None) or request.cookies.get(
        REFRESH_COOKIE_NAME
    )
    if raw_refresh:
        try:
            r_payload = decode_refresh_token(raw_refresh)
            await revoke_token_jti(r_payload.get("jti"))
        except AppError:
            pass
    clear_auth_cookies(response)
    return {"ok": True}
