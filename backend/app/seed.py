"""Idempotent database seed script matching frontend demo credentials and NH-19 corridor."""

import asyncio
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password, normalize_phone
from app.db.base import (
    Base,
    ConsignmentStatus,
    EscrowEventType,
    KycStatus,
    SettlementStatus,
    UserRole,
)
from app.db.session import AsyncSessionLocal, engine
from app.db.types import point_ewkt
from app.models.logistics import Consignment
from app.models.user import DriverProfile, User
from app.services.escrow import record_escrow_event
from app.services.pricing import compute_consignment_quote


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


async def _upsert_sample_consignment(
    db: AsyncSession,
    *,
    shipper_id: int,
    title: str,
    weight_kg: int,
    pickup_name: str,
    pickup_lat: float,
    pickup_lon: float,
    dropoff_name: str,
    dropoff_lat: float,
    dropoff_lon: float,
    pickup_otp: str,
    delivery_otp: str,
) -> None:
    res = await db.execute(
        select(Consignment).where(
            Consignment.shipper_id == shipper_id,
            Consignment.title == title,
        )
    )
    if res.scalar_one_or_none() is not None:
        return

    now = datetime.now(timezone.utc)
    quote = compute_consignment_quote(
        origin_lat=pickup_lat,
        origin_lon=pickup_lon,
        dest_lat=dropoff_lat,
        dest_lon=dropoff_lon,
        weight_kg=weight_kg,
    )
    c = Consignment(
        shipper_id=shipper_id,
        title=title,
        weight_kg=weight_kg,
        pickup_name=pickup_name,
        pickup_lat=pickup_lat,
        pickup_lon=pickup_lon,
        dropoff_name=dropoff_name,
        dropoff_lat=dropoff_lat,
        dropoff_lon=dropoff_lon,
        pickup_geom=point_ewkt(pickup_lon, pickup_lat),
        dropoff_geom=point_ewkt(dropoff_lon, dropoff_lat),
        window_start=now,
        window_end=now + timedelta(hours=10),
        market_rate_inr=quote.market_rate_inr,
        offered_rate=quote.pooled_rate_inr,
        status=ConsignmentStatus.CREATED,
        pickup_otp=pickup_otp,
        delivery_otp=delivery_otp,
        settlement_status=SettlementStatus.PENDING,
    )
    db.add(c)
    await db.flush()
    await record_escrow_event(
        db,
        event_type=EscrowEventType.SHIPPER_ESCROW_LOCK,
        amount_inr=c.offered_rate,
        consignment_id=c.id,
        user_id=shipper_id,
        idempotency_key=f"seed-escrow-lock:{c.id}",
    )


async def seed_database() -> None:
    """Seed SELLER, VERIFIED DRIVER, ADMIN, HUB_STAFF, and NH-19 corridor consignments idempotently."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        seller = await _upsert_user(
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
            db.add(
                DriverProfile(
                    user_id=driver.id,
                    license_no="UP8020150012345",
                    vehicle_reg="UP-80-BT-4921",
                    vehicle_model="Tata Prima 18T",
                    capacity_kg=18000,
                    doc_url="/uploads/seed-dl-rc.pdf",
                    kyc_status=KycStatus.VERIFIED,
                )
            )

        await _upsert_user(
            db,
            name="BackHaulX Ops Admin",
            phone="+91 90000 00001",
            email="admin@backhaulx.in",
            password="BackHaulX@2026",
            role=UserRole.ADMIN,
        )

        await _upsert_user(
            db,
            name="NH-19 Sikandra Micro-Hub",
            phone="+91 90000 00002",
            email="hub@backhaulx.in",
            password="BackHaulX@2026",
            role=UserRole.HUB_STAFF,
        )

        # Sample NH-19 Agra -> Kanpur corridor loads
        await _upsert_sample_consignment(
            db,
            shipper_id=seller.id,
            title="Leather Footwear Cartons (Agra -> Kanpur)",
            weight_kg=1200,
            pickup_name="Sikandra Industrial Area, Agra",
            pickup_lat=27.2102,
            pickup_lon=77.9511,
            dropoff_name="Fazalganj Industrial Estate, Kanpur",
            dropoff_lat=26.4622,
            dropoff_lon=80.3055,
            pickup_otp="4821",
            delivery_otp="7394",
        )
        await _upsert_sample_consignment(
            db,
            shipper_id=seller.id,
            title="Glassware Packaging Pallets (Firozabad -> Etawah)",
            weight_kg=850,
            pickup_name="Firozabad Glass Cluster, NH-19",
            pickup_lat=27.1591,
            pickup_lon=78.3957,
            dropoff_name="Etawah Bypass Logistics Point",
            dropoff_lat=26.7855,
            dropoff_lon=79.0215,
            pickup_otp="6190",
            delivery_otp="2048",
        )

        await db.commit()
    print(
        "Seeded SELLER (dispatch@agrafootwear.in), VERIFIED DRIVER (+91 98765 43210), "
        "ADMIN (admin@backhaulx.in), HUB_STAFF (hub@backhaulx.in), and NH-19 loads."
    )


if __name__ == "__main__":
    asyncio.run(seed_database())
