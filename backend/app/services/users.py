"""Shared user creation service used by public register and admin user creation."""

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import hash_password, normalize_phone
from app.db.base import KycStatus, UserRole
from app.models.user import DriverProfile, User


async def create_user_account(
    db: AsyncSession,
    *,
    name: str,
    phone: str,
    email: str,
    password: str,
    role: UserRole,
) -> User:
    """Create a user (and initial DriverProfile if DRIVER), enforcing uniqueness."""
    clean_phone = phone.strip()
    phone_norm = normalize_phone(clean_phone)
    clean_email = email.strip().lower()

    if len(phone_norm) < 8:
        raise AppError(
            422,
            "INVALID_PHONE",
            "Please provide a valid phone number.",
            {"phone": phone},
        )

    existing = await db.execute(
        select(User).where(
            or_(
                User.email == clean_email,
                User.phone_normalized == phone_norm,
            )
        )
    )
    if existing.scalar_one_or_none() is not None:
        raise AppError(
            409,
            "USER_ALREADY_EXISTS",
            "An account with this email or phone number already exists.",
        )

    user = User(
        name=name.strip(),
        phone=clean_phone,
        phone_normalized=phone_norm,
        email=clean_email,
        password_hash=hash_password(password),
        role=role,
    )
    db.add(user)
    await db.flush()

    if role == UserRole.DRIVER:
        db.add(DriverProfile(user_id=user.id, kyc_status=KycStatus.PENDING))
        await db.flush()

    await db.commit()
    await db.refresh(user)
    return user
