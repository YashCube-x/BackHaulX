"""Tests for Alembic migration and seed script idempotency."""

from pathlib import Path
import subprocess
import sys

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import KycStatus, UserRole
from app.models.user import DriverProfile, User
from app.seed import _upsert_user


async def test_alembic_upgrade_head_on_sqlite(tmp_path: Path) -> None:
    db_path = tmp_path / "alembic_test.db"
    backend_dir = Path(__file__).resolve().parent.parent
    env = {"DATABASE_URL": f"sqlite+aiosqlite:///{db_path}"}
    import os

    full_env = {**os.environ, **env}
    proc = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=backend_dir,
        env=full_env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr + proc.stdout


async def test_seed_credentials_work_for_login(
    db_session: AsyncSession, client: AsyncClient
) -> None:
    await _upsert_user(
        db_session,
        name="Agra Footwear Dispatch",
        phone="+91 98111 22334",
        email="dispatch@agrafootwear.in",
        password="BackHaulX@2026",
        role=UserRole.SELLER,
    )
    driver = await _upsert_user(
        db_session,
        name="Rajesh Kumar",
        phone="+91 98765 43210",
        email="rajesh.driver@backhaulx.in",
        password="BackHaulX@2026",
        role=UserRole.DRIVER,
    )
    db_session.add(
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
    await db_session.commit()

    # Re-running _upsert_user should be idempotent
    same = await _upsert_user(
        db_session,
        name="Agra Footwear Dispatch",
        phone="+91 98111 22334",
        email="dispatch@agrafootwear.in",
        password="BackHaulX@2026",
        role=UserRole.SELLER,
    )
    assert same.email == "dispatch@agrafootwear.in"

    res_seller = await client.post(
        "/api/v1/auth/login",
        json={"phone_or_email": "dispatch@agrafootwear.in", "password": "BackHaulX@2026"},
    )
    assert res_seller.status_code == 200
    assert res_seller.json()["user"]["role"] == "SELLER"

    res_driver = await client.post(
        "/api/v1/auth/login",
        json={"phone_or_email": "+91 98765 43210", "password": "BackHaulX@2026"},
    )
    assert res_driver.status_code == 200
    assert res_driver.json()["user"]["role"] == "DRIVER"
    assert res_driver.json()["user"]["kyc_status"] == "VERIFIED"

    profiles = (await db_session.execute(select(DriverProfile))).scalars().all()
    assert len(profiles) == 1
