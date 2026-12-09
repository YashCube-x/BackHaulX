"""Security helpers: password hashing, JWT tokens, and RBAC/KYC dependencies."""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import re
import time
from typing import Callable
from uuid import uuid4

import bcrypt
import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.errors import AppError
from app.db.base import KycStatus, UserRole
from app.db.session import get_db
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


def normalize_phone(phone: str) -> str:
    """Normalize phone string by removing spaces, dashes, and parentheses."""
    return re.sub(r"[\s\-()]+", "", phone.strip())


def hash_password(password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def _create_token(
    user_id: int,
    role: UserRole,
    token_type: str,
    expires_delta: timedelta,
) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "role": role.value,
        "type": token_type,
        "jti": uuid4().hex,
        "iat": now,
        "exp": now + expires_delta,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def create_access_token(user_id: int, role: UserRole) -> str:
    """Create a signed JWT access token carrying user ID and role."""
    settings = get_settings()
    return _create_token(
        user_id=user_id,
        role=role,
        token_type="access",
        expires_delta=timedelta(minutes=settings.access_token_expire_minutes),
    )


def create_refresh_token(user_id: int, role: UserRole) -> str:
    """Create a signed JWT refresh token."""
    settings = get_settings()
    return _create_token(
        user_id=user_id,
        role=role,
        token_type="refresh",
        expires_delta=timedelta(days=settings.refresh_token_expire_days),
    )


def _decode_token(token: str, expected_type: str) -> dict:
    """Decode and validate a JWT of expected_type, raising AppError on failure."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
        )
    except jwt.ExpiredSignatureError as exc:
        raise AppError(401, "TOKEN_EXPIRED", "Your session has expired. Please sign in again.") from exc
    except jwt.InvalidTokenError as exc:
        raise AppError(401, "INVALID_TOKEN", "Invalid authentication token.") from exc

    if payload.get("type") != expected_type or not payload.get("sub") or not payload.get("role"):
        raise AppError(401, "INVALID_TOKEN", "Invalid authentication token claims.")
    return payload


def decode_access_token(token: str) -> dict:
    """Decode and validate an access JWT, raising AppError on failure."""
    return _decode_token(token, "access")


def decode_refresh_token(token: str) -> dict:
    """Decode and validate a refresh JWT, raising AppError on failure."""
    return _decode_token(token, "refresh")


_revoked_jtis: set[str] = set()


async def revoke_token_jti(jti: str | None, ttl_seconds: int = 7 * 24 * 3600) -> None:
    """Revoke a JWT ID in Redis (with in-memory fallback)."""
    if not jti:
        return
    _revoked_jtis.add(jti)
    from app.services.realtime import realtime_hub

    client = await realtime_hub.get_redis()
    if client is not None:
        try:
            await client.setex(f"backhaulx:revoked_jti:{jti}", max(60, ttl_seconds), "1")
        except Exception:
            pass


async def is_token_revoked(jti: str | None) -> bool:
    """Return True if a JWT ID has been revoked via logout/rotation."""
    if not jti:
        return False
    if jti in _revoked_jtis:
        return True
    from app.services.realtime import realtime_hub

    client = await realtime_hub.get_redis()
    if client is not None:
        try:
            return bool(await client.exists(f"backhaulx:revoked_jti:{jti}"))
        except Exception:
            pass
    return False


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Resolve authenticated User from Bearer access token."""
    if credentials is None or not credentials.credentials:
        raise AppError(401, "UNAUTHORIZED", "Authentication required. Please sign in.")

    payload = decode_access_token(credentials.credentials)
    if await is_token_revoked(payload.get("jti")):
        raise AppError(401, "TOKEN_REVOKED", "Your session was signed out. Please sign in again.")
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
    if user is None:
        raise AppError(401, "UNAUTHORIZED", "User account no longer exists.")

    if payload.get("role") != user.role.value:
        raise AppError(401, "INVALID_TOKEN", "Token role does not match account.")

    return user


async def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """Resolve authenticated User if Bearer header is present, otherwise return None."""
    if credentials is None or not credentials.credentials:
        return None
    return await get_current_user(credentials, db)


def create_ws_tracking_token(trip_id: int, ttl_seconds: int = 24 * 3600) -> str:
    """Issue a short-lived HMAC token scoped to trip_id for public /ws/track/{trip_id}."""
    exp = int(time.time()) + max(60, ttl_seconds)
    msg = f"ws:{trip_id}:{exp}".encode("utf-8")
    sig = hmac.new(get_settings().jwt_secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return f"{exp}.{sig}"


def verify_ws_tracking_token(token: str | None, trip_id: int) -> bool:
    """Verify a scoped HMAC tracking token for trip_id."""
    if not token or "." not in token:
        return False
    exp_str, sig = token.split(".", 1)
    try:
        exp = int(exp_str)
    except ValueError:
        return False
    if exp < int(time.time()):
        return False
    msg = f"ws:{trip_id}:{exp}".encode("utf-8")
    expected = hmac.new(get_settings().jwt_secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig.strip(), expected)


def require_roles(*allowed_roles: UserRole) -> Callable[..., User]:
    """Build a FastAPI dependency enforcing that the user holds one of allowed_roles."""

    async def _guard(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise AppError(
                403,
                "FORBIDDEN",
                "You do not have permission to perform this action.",
                {"required_roles": [r.value for r in allowed_roles]},
            )
        return current_user

    return _guard


async def require_verified_driver(
    current_user: User = Depends(require_roles(UserRole.DRIVER)),
) -> User:
    """Ensure the authenticated driver has VERIFIED KYC before trip matching/accepting."""
    profile = current_user.driver_profile
    kyc_status = profile.kyc_status if profile else KycStatus.PENDING
    if kyc_status != KycStatus.VERIFIED:
        raise AppError(
            403,
            "DRIVER_KYC_NOT_VERIFIED",
            "Your driver KYC must be verified before you can broadcast or accept trips.",
            {"kyc_status": kyc_status.value},
        )
    return current_user
