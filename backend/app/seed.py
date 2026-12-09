"""Idempotent database seed script matching frontend demo credentials."""

import asyncio

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password, normalize_phone
from app.db.base import Base, KycStatus, UserRole
from app.db.session import AsyncSessionLocal, engine
from app.models.user import DriverProfile, User


async def _upsert_user(
    db: AsyncSession,
    *,
    name: str,
    phone: str,
    email: str,
    password: str,
    role: UserRole,
) -> User:
    phone_norm = normalize_phone(phone)
    clean_email = email.lower()
    result = await db.execute(select(User).where(User.email == clean_email))
    user = result.scalar_one_or_none()
    if user is None:
        user = User(
            name=name,
            phone=phone,
            phone_normalized=phone_norm,
            email=clean_email,
            password_hash=hash_password(password),
            role=role,
        )
        db.add(user)
        await db.flush()
    return user


async def seed_database() -> None:
    """Seed SELLER, VERIFIED DRIVER, and ADMIN users idempotently."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        await _upsert_user(
            db,
            name="Agra Footwear Dispatch",
            phone="+91 98111 22334",
            email="dispatch@agrafootwear.in",
            password="BackHaulX@2026",
            role=UserRole.SELLER,
        )

        driver = await _upsert_user(
            db,
            name="Rajesh Kumar",
            phone="+91 98765 43210",
            email="rajesh.driver@backhaulx.in",
            password="BackHaulX@2026",
            role=UserRole.DRIVER,
        )
        prof_res = await db.execute(
            select(DriverProfile).where(DriverProfile.user_id == driver.id)
        )
        profile = prof_res.scalar_one_or_none()
        if profile is None:
            profile = DriverProfile(
                user_id=driver.id,
                license_no="UP8020150012345",
                vehicle_reg="UP-80-BT-4921",
                vehicle_model="Tata Prima 18T",
                capacity_kg=18000,
                doc_url="/uploads/seed-dl-rc.pdf",
                kyc_status=KycStatus.VERIFIED,
            )
            db.add(profile)

        await _upsert_user(
            db,
            name="BackHaulX Ops Admin",
            phone="+91 90000 00001",
            email="admin@backhaulx.in",
            password="BackHaulX@2026",
            role=UserRole.ADMIN,
        )

        await db.commit()
    print("Seeded SELLER (dispatch@agrafootwear.in), VERIFIED DRIVER (+91 98765 43210), and ADMIN (admin@backhaulx.in).")


if __name__ == "__main__":
    asyncio.run(seed_database())
