"""Tests for Celery worker configuration, Beat schedule, retries, and background tasks (#57)."""

from datetime import datetime, timedelta, timezone

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.security import create_access_token, hash_password
from app.db.base import ConsignmentStatus, SettlementStatus, TripStatus, UserRole
from app.db.types import point_ewkt
from app.models.logistics import Consignment, ReturnTrip
from app.models.user import DriverProfile, User
from app.services.geo import encode_polyline
from app.tasks import (
    expire_stale_consignments_task,
    proactive_corridor_match_task,
    run_expiration_sweep,
    run_proactive_corridor_match,
    set_task_session_factory,
)
from app.worker import celery_app


def test_celery_app_config_and_beat_schedule() -> None:
    assert "expire-stale-consignments" in celery_app.conf.beat_schedule
    assert "proactive-corridor-matching" in celery_app.conf.beat_schedule
    assert celery_app.conf.task_acks_late is True
    assert expire_stale_consignments_task.max_retries == 3
    assert proactive_corridor_match_task.max_retries == 3


async def test_celery_background_corroutines_and_admin_worker_health(
    db_session: AsyncSession,
    client: AsyncClient,
) -> None:
    session_factory = async_sessionmaker(
        bind=db_session.bind,
        class_=AsyncSession,
        expire_on_commit=False,
    )
    set_task_session_factory(session_factory)
    try:
        seller = User(
            name="Celery Seller",
            phone="+91 98111 44556",
            phone_normalized="+919811144556",
            email="celery-seller@backhaulx.in",
            password_hash=hash_password("Seller@2026"),
            role=UserRole.SELLER,
        )
        driver_user = User(
            name="Celery Driver",
            phone="+91 98111 44557",
            phone_normalized="+919811144557",
            email="celery-driver@backhaulx.in",
            password_hash=hash_password("Driver@2026"),
            role=UserRole.DRIVER,
        )
        admin = User(
            name="Celery Admin",
            phone="+91 98111 44558",
            phone_normalized="+919811144558",
            email="celery-admin@backhaulx.in",
            password_hash=hash_password("Admin@2026"),
            role=UserRole.ADMIN,
        )
        db_session.add_all([seller, driver_user, admin])
        await db_session.flush()

        drv = DriverProfile(
            user_id=driver_user.id,
            license_no="UP80CELERY1",
            vehicle_reg="UP80CE0001",
            capacity_kg=7000.0,
            capacity_cbm=36.0,
        )
        db_session.add(drv)
        await db_session.flush()

        now = datetime.now(timezone.utc)
        route_poly = encode_polyline([(27.1767, 78.0081), (26.7855, 79.0215), (26.4499, 80.3319)])
        trip = ReturnTrip(
            driver_id=driver_user.id,
            origin_name="Agra",
            origin_lat=27.1767,
            origin_lon=78.0081,
            dest_name="Kanpur",
            dest_lat=26.4499,
            dest_lon=80.3319,
            vehicle_capacity_kg=7000,
            vehicle_capacity_cbm=36.0,
            deadline_minutes=600,
            buffer_meters=15000,
            route_polyline=route_poly,
            status=TripStatus.MATCHED,
        )
        fresh = Consignment(
            shipper_id=seller.id,
            title="Proactive Match Load",
            weight_kg=500.0,
            pickup_name="Firozabad",
            pickup_lat=27.1591,
            pickup_lon=78.3957,
            dropoff_name="Etawah",
            dropoff_lat=26.7855,
            dropoff_lon=79.0215,
            pickup_geom=point_ewkt(78.3957, 27.1591),
            dropoff_geom=point_ewkt(79.0215, 26.7855),
            window_start=now,
            window_end=now + timedelta(hours=6),
            market_rate_inr=3000.0,
            offered_rate=1400.0,
            status=ConsignmentStatus.CREATED,
            pickup_otp="1111",
            delivery_otp="2222",
            settlement_status=SettlementStatus.PENDING,
        )
        stale = Consignment(
            shipper_id=seller.id,
            title="Expired Load",
            weight_kg=400.0,
            pickup_name="Agra",
            pickup_lat=27.1767,
            pickup_lon=78.0081,
            dropoff_name="Kanpur",
            dropoff_lat=26.4499,
            dropoff_lon=80.3319,
            pickup_geom=point_ewkt(78.0081, 27.1767),
            dropoff_geom=point_ewkt(80.3319, 26.4499),
            window_start=now - timedelta(hours=10),
            window_end=now - timedelta(hours=1),
            market_rate_inr=2500.0,
            offered_rate=1100.0,
            status=ConsignmentStatus.CREATED,
            pickup_otp="3333",
            delivery_otp="4444",
            settlement_status=SettlementStatus.PENDING,
        )
        db_session.add_all([trip, fresh, stale])
        await db_session.commit()

        exp_res = await run_expiration_sweep()
        assert exp_res["expired_count"] == 1
        assert stale.id in exp_res["expired_ids"]
        # Second sweep is idempotent.
        assert (await run_expiration_sweep())["expired_count"] == 0

        match_res = await run_proactive_corridor_match()
        assert match_res["matched_count"] == 1
        assert fresh.id in match_res["matched_ids"]
        # Second match run is idempotent.
        assert (await run_proactive_corridor_match())["matched_count"] == 0

        await db_session.refresh(fresh)
        await db_session.refresh(stale)
        assert fresh.status == ConsignmentStatus.CORRIDOR_MATCHED
        assert stale.status == ConsignmentStatus.EXPIRED

        admin_token = create_access_token(user_id=admin.id, role=UserRole.ADMIN)
        health = await client.get(
            "/api/v1/admin/worker-health",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert health.status_code == 200
        body = health.json()
        assert "backhaulx.tasks.expire_stale_consignments" in body["registered_tasks"]
        assert "expire-stale-consignments" in body["beat_schedule"]
    finally:
        set_task_session_factory(None)
