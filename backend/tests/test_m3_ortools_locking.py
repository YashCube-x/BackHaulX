"""Module 3 tests: quotes, OR-Tools PDPTW speed/constraints, atomic accept & 409 concurrency lock."""

import asyncio
from datetime import datetime, timedelta, timezone
import time

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.security import create_access_token, hash_password, normalize_phone
from app.db.base import ConsignmentStatus, KycStatus, SettlementStatus, UserRole
from app.db.session import get_db
from app.db.types import point_ewkt
from app.main import app
from app.models.logistics import Consignment
from app.models.user import DriverProfile, User
from app.services.optimizer import solve_pdptw_bundle


async def _create_verified_driver(db: AsyncSession, idx: int) -> tuple[User, str]:
    user = User(
        name=f"Driver {idx}",
        phone=f"+91 98000 000{idx:02d}",
        phone_normalized=normalize_phone(f"+91 98000 000{idx:02d}"),
        email=f"driver{idx}@backhaulx.in",
        password_hash=hash_password("Driver@2026"),
        role=UserRole.DRIVER,
    )
    db.add(user)
    await db.flush()
    db.add(
        DriverProfile(
            user_id=user.id,
            license_no=f"UP80DL000{idx}",
            vehicle_reg=f"UP-80-TX-10{idx:02d}",
            capacity_kg=7000,
            doc_url="/uploads/kyc/seed.pdf",
            kyc_status=KycStatus.VERIFIED,
        )
    )
    await db.commit()
    return user, create_access_token(user.id, user.role)


async def test_consignment_quote_endpoint(client: AsyncClient) -> None:
    res = await client.post(
        "/api/v1/consignments/quote",
        json={
            "origin_lat": 27.1767,
            "origin_lon": 78.0081,
            "dest_lat": 26.4499,
            "dest_lon": 80.3319,
            "weight_kg": 1200,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert set(data.keys()) == {"market_rate_inr", "pooled_rate_inr", "savings_pct"}
    assert data["pooled_rate_inr"] < data["market_rate_inr"]
    assert data["savings_pct"] > 20.0


def test_ortools_pdptw_solves_under_200ms_with_precedence() -> None:
    now = datetime.now(timezone.utc)
    candidates = [
        Consignment(
            id=i + 1,
            shipper_id=1,
            title=f"Load {i + 1}",
            weight_kg=900,
            pickup_name=f"P{i}",
            pickup_lat=27.15 - i * 0.08,
            pickup_lon=78.10 + i * 0.35,
            dropoff_name=f"D{i}",
            dropoff_lat=26.90 - i * 0.08,
            dropoff_lon=78.80 + i * 0.30,
            window_start=now,
            window_end=now + timedelta(hours=8),
            market_rate_inr=3800.0,
            offered_rate=1900.0 + i * 100,
            status=ConsignmentStatus.CREATED,
            pickup_otp="1111",
            delivery_otp="2222",
            settlement_status=SettlementStatus.PENDING,
        )
        for i in range(4)  # 4 loads = 8 pickup/delivery nodes + 2 depots = 10 nodes
    ]

    t0 = time.perf_counter()
    res = solve_pdptw_bundle(
        origin_name="Agra",
        origin_lat=27.1767,
        origin_lon=78.0081,
        dest_name="Kanpur",
        dest_lat=26.4499,
        dest_lon=80.3319,
        vehicle_capacity_kg=5000,
        deadline_minutes=600,
        baseline_distance_km=290.0,
        candidates=candidates,
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assert elapsed_ms < 200.0, f"OR-Tools took {elapsed_ms:.1f}ms (must be <200ms)"
    assert len(res.selected_consignments) == 4
    assert res.gross_billing > 0
    assert res.advance_60_pct == round(res.gross_billing * 0.60, 2)

    # Verify pickup precedes dropoff for every selected consignment
    pickup_idx: dict[int, int] = {}
    dropoff_idx: dict[int, int] = {}
    for pos, step in enumerate(res.route_steps):
        if step["type"] == "PICKUP":
            pickup_idx[int(step["consignment_id"])] = pos
        elif step["type"] == "DROPOFF":
            dropoff_idx[int(step["consignment_id"])] = pos
    for cid in pickup_idx:
        assert pickup_idx[cid] < dropoff_idx[cid]


async def test_partial_accept_decline_and_concurrent_409_lock(
    db_session: AsyncSession,
    client: AsyncClient,
    monkeypatch,
) -> None:
    # Avoid external OSRM HTTP call in tests
    from app.services import geo

    async def _offline_route(waypoints, *, allow_network=True):
        return await geo.fetch_osrm_route(waypoints, allow_network=False)

    monkeypatch.setattr("app.api.v1.trips.fetch_osrm_route", _offline_route)

    seller = User(
        name="Agra Seller",
        phone="+91 98111 22334",
        phone_normalized="+919811122334",
        email="m3-seller@backhaulx.in",
        password_hash=hash_password("Seller@2026"),
        role=UserRole.SELLER,
    )
    db_session.add(seller)
    await db_session.flush()
    now = datetime.now(timezone.utc)
    c1 = Consignment(
        shipper_id=seller.id,
        title="Load A",
        weight_kg=1000,
        pickup_name="Firozabad",
        pickup_lat=27.1591,
        pickup_lon=78.3957,
        dropoff_name="Etawah",
        dropoff_lat=26.7855,
        dropoff_lon=79.0215,
        pickup_geom=point_ewkt(78.3957, 27.1591),
        dropoff_geom=point_ewkt(79.0215, 26.7855),
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=3600.0,
        offered_rate=1800.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="1111",
        delivery_otp="2222",
        settlement_status=SettlementStatus.PENDING,
    )
    c2 = Consignment(
        shipper_id=seller.id,
        title="Load B",
        weight_kg=1200,
        pickup_name="Shikohabad",
        pickup_lat=27.01,
        pickup_lon=78.58,
        dropoff_name="Fazalganj, Kanpur",
        dropoff_lat=26.4622,
        dropoff_lon=80.3055,
        pickup_geom=point_ewkt(78.58, 27.01),
        dropoff_geom=point_ewkt(80.3055, 26.4622),
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=4000.0,
        offered_rate=2000.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="3333",
        delivery_otp="4444",
        settlement_status=SettlementStatus.PENDING,
    )
    db_session.add_all([c1, c2])
    await db_session.commit()

    _, d1_token = await _create_verified_driver(db_session, 1)
    _, d2_token = await _create_verified_driver(db_session, 2)

    match_payload = {
        "origin_name": "Agra",
        "origin_lat": 27.1767,
        "origin_lon": 78.0081,
        "dest_name": "Kanpur",
        "dest_lat": 26.4499,
        "dest_lon": 80.3319,
        "vehicle_capacity_kg": 7000,
        "deadline_minutes": 600,
        "buffer_meters": 15000,
    }
    m1 = await client.post(
        "/api/v1/trips/match",
        json=match_payload,
        headers={"Authorization": f"Bearer {d1_token}"},
    )
    m2 = await client.post(
        "/api/v1/trips/match",
        json=match_payload,
        headers={"Authorization": f"Bearer {d2_token}"},
    )
    assert m1.status_code == 200 and m2.status_code == 200
    t1_id = m1.json()["trip_id"]
    t2_id = m2.json()["trip_id"]
    assert len(m1.json()["matched_consignments"]) == 2
    assert "pickup_otp" not in m1.json()["matched_consignments"][0]

    # Give each concurrent HTTP request its own AsyncSession against the same DB
    session_factory = async_sessionmaker(
        bind=db_session.bind,
        class_=AsyncSession,
        expire_on_commit=False,
    )

    async def _per_request_db():
        async with session_factory() as s:
            yield s

    app.dependency_overrides[get_db] = _per_request_db

    # Concurrent accept on overlapping consignment c1: exactly 1 succeeds (200) and 1 gets 409
    r1, r2 = await asyncio.gather(
        client.post(
            f"/api/v1/trips/{t1_id}/accept",
            json={"consignment_ids": [c1.id]},
            headers={"Authorization": f"Bearer {d1_token}"},
        ),
        client.post(
            f"/api/v1/trips/{t2_id}/accept",
            json={"consignment_ids": [c1.id]},
            headers={"Authorization": f"Bearer {d2_token}"},
        ),
    )
    statuses = sorted([r1.status_code, r2.status_code])
    assert statuses == [200, 409], (r1.text, r2.text)

    winner = r1 if r1.status_code == 200 else r2
    loser = r2 if r1.status_code == 200 else r1
    assert winner.json()["status"] == "ASSIGNED"
    assert winner.json()["advance_amount"] == round(c1.offered_rate * 0.60, 2)
    assert "google.com/maps/dir/" in winner.json()["google_maps_url"]
    assert loser.json()["error_code"] == "CONSIGNMENT_ALREADY_LOCKED"

    # Driver 2 can still decline their unmatched trip offer cleanly
    dec = await client.post(
        f"/api/v1/trips/{t2_id}/decline",
        headers={"Authorization": f"Bearer {d2_token}"},
    )
    assert dec.status_code == 200
    assert dec.json() == {"trip_id": t2_id, "status": "DECLINED"}


async def test_active_trip_and_idempotent_double_accept(
    db_session: AsyncSession,
    client: AsyncClient,
    monkeypatch,
) -> None:
    from app.services import geo

    async def _offline_route(waypoints, *, allow_network=True):
        return await geo.fetch_osrm_route(waypoints, allow_network=False)

    monkeypatch.setattr("app.api.v1.trips.fetch_osrm_route", _offline_route)

    seller = User(
        name="Active Trip Seller",
        phone="+91 98111 33445",
        phone_normalized="+919811133445",
        email="active-seller@backhaulx.in",
        password_hash=hash_password("Seller@2026"),
        role=UserRole.SELLER,
    )
    db_session.add(seller)
    await db_session.flush()
    now = datetime.now(timezone.utc)
    c1 = Consignment(
        shipper_id=seller.id,
        title="Leather Footwear Batch",
        weight_kg=900,
        pickup_name="Firozabad",
        pickup_lat=27.1591,
        pickup_lon=78.3957,
        dropoff_name="Etawah",
        dropoff_lat=26.7855,
        dropoff_lon=79.0215,
        pickup_geom=point_ewkt(78.3957, 27.1591),
        dropoff_geom=point_ewkt(79.0215, 26.7855),
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=3600.0,
        offered_rate=1800.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="1111",
        delivery_otp="2222",
        settlement_status=SettlementStatus.PENDING,
    )
    db_session.add(c1)
    await db_session.commit()

    _, d_token = await _create_verified_driver(db_session, 9)

    before = await client.get(
        "/api/v1/trips/active",
        headers={"Authorization": f"Bearer {d_token}"},
    )
    assert before.status_code == 200
    assert before.json() is None

    match_res = await client.post(
        "/api/v1/trips/match",
        json={
            "origin_name": "Agra",
            "origin_lat": 27.1767,
            "origin_lon": 78.0081,
            "dest_name": "Kanpur",
            "dest_lat": 26.4499,
            "dest_lon": 80.3319,
            "vehicle_capacity_kg": 7000,
            "deadline_minutes": 600,
            "buffer_meters": 15000,
        },
        headers={"Authorization": f"Bearer {d_token}"},
    )
    assert match_res.status_code == 200
    trip_id = match_res.json()["trip_id"]

    first = await client.post(
        f"/api/v1/trips/{trip_id}/accept",
        headers={"Authorization": f"Bearer {d_token}"},
    )
    second = await client.post(
        f"/api/v1/trips/{trip_id}/accept",
        headers={"Authorization": f"Bearer {d_token}"},
    )
    assert first.status_code == 200
    assert second.status_code == 200
    assert second.json() == first.json()

    active = await client.get(
        "/api/v1/trips/active",
        headers={"Authorization": f"Bearer {d_token}"},
    )
    assert active.status_code == 200
    data = active.json()
    assert data["trip_id"] == trip_id
    assert data["status"] == "ASSIGNED"
    assert len(data["consignments"]) == 1
    assert data["consignments"][0]["id"] == c1.id
    assert data["consignments"][0]["status"] == "ASSIGNED"
