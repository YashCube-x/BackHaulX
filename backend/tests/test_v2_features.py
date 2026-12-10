"""Tests for V2 volumetric matching, OSRM table & curfews, disputes/ratings/audit, and cookie/geofence security."""

from datetime import datetime, timedelta, timezone

from httpx import AsyncClient
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.security import create_access_token, hash_password
from app.db.base import (
    CargoCategory,
    ConsignmentStatus,
    KycStatus,
    SettlementStatus,
    UserRole,
)
from app.models.logistics import Consignment
from app.models.user import DriverProfile, User
from app.services.optimizer import solve_pdptw_bundle


def _make_load(
    cid: int,
    *,
    weight_kg: int = 500,
    volume_cbm: float = 2.0,
    cargo_category: CargoCategory = CargoCategory.GENERAL,
    offered_rate: float = 2000.0,
    pickup_lat: float = 27.10,
    pickup_lon: float = 78.20,
    dropoff_lat: float = 26.70,
    dropoff_lon: float = 79.40,
) -> Consignment:
    now = datetime.now(timezone.utc)
    return Consignment(
        id=cid,
        shipper_id=1,
        title=f"Cargo {cid}",
        weight_kg=weight_kg,
        volume_cbm=volume_cbm,
        cargo_category=cargo_category,
        pickup_name=f"Pickup {cid}",
        pickup_lat=pickup_lat,
        pickup_lon=pickup_lon,
        dropoff_name=f"Dropoff {cid}",
        dropoff_lat=dropoff_lat,
        dropoff_lon=dropoff_lon,
        window_start=now,
        window_end=now + timedelta(hours=10),
        market_rate_inr=offered_rate * 2,
        offered_rate=offered_rate,
        status=ConsignmentStatus.CREATED,
        pickup_otp="1111",
        delivery_otp="2222",
        settlement_status=SettlementStatus.PENDING,
    )


def test_volumetric_capacity_and_cargo_incompatibility_constraints() -> None:
    # Both loads weigh only 500 kg (under 5000 kg), but together consume 12 + 12 = 24 m3 > 16 m3.
    bulky_a = _make_load(1, weight_kg=500, volume_cbm=12.0, offered_rate=2200.0)
    bulky_b = _make_load(2, weight_kg=500, volume_cbm=12.0, offered_rate=1800.0)
    res_vol = solve_pdptw_bundle(
        origin_name="Agra",
        origin_lat=27.1767,
        origin_lon=78.0081,
        dest_name="Kanpur",
        dest_lat=26.4499,
        dest_lon=80.3319,
        vehicle_capacity_kg=5000,
        vehicle_capacity_cbm=16.0,
        deadline_minutes=600,
        baseline_distance_km=290.0,
        candidates=[bulky_a, bulky_b],
    )
    assert [c.id for c in res_vol.selected_consignments] == [1]
    assert res_vol.total_volume_cbm == 12.0

    # HAZARDOUS and FOOD fit weight & volume together, but OR-Tools must keep only the higher-payout one.
    food = _make_load(
        10, weight_kg=400, volume_cbm=2.0, cargo_category=CargoCategory.FOOD, offered_rate=2600.0
    )
    haz = _make_load(
        11, weight_kg=400, volume_cbm=2.0, cargo_category=CargoCategory.HAZARDOUS, offered_rate=1900.0
    )
    res_compat = solve_pdptw_bundle(
        origin_name="Agra",
        origin_lat=27.1767,
        origin_lon=78.0081,
        dest_name="Kanpur",
        dest_lat=26.4499,
        dest_lon=80.3319,
        vehicle_capacity_kg=5000,
        vehicle_capacity_cbm=36.0,
        deadline_minutes=600,
        baseline_distance_km=290.0,
        candidates=[food, haz],
    )
    assert [c.id for c in res_compat.selected_consignments] == [10]


def test_osrm_table_matrix_and_city_no_entry_curfew_windows() -> None:
    # Stop located right in Agra city center (no-entry curfew 07:00-22:00 IST).
    agra_center_load = _make_load(
        21,
        weight_kg=500,
        volume_cbm=2.0,
        pickup_lat=27.1767,
        pickup_lon=78.0081,
        dropoff_lat=26.70,
        dropoff_lon=79.40,
    )
    # 5 nodes: 0=Origin, 1=Dest, 2=Anchor, 3=Pickup, 4=Dropoff
    dist_m = [[0 if i == j else 25_000 for j in range(5)] for i in range(5)]
    dist_m[0][1] = 280_000
    dur_min = [[0 if i == j else 25 for j in range(5)] for i in range(5)]
    dur_min[0][1] = 300

    # Departure at 08:30 UTC (14:00 IST) with a 240-min deadline cannot reach post-22:00 IST window.
    daytime_dep = datetime(2026, 12, 10, 8, 30, tzinfo=timezone.utc)
    res_curfew = solve_pdptw_bundle(
        origin_name="Agra Outer",
        origin_lat=27.28,
        origin_lon=77.85,
        dest_name="Kanpur Outer",
        dest_lat=26.55,
        dest_lon=80.45,
        vehicle_capacity_kg=5000,
        vehicle_capacity_cbm=36.0,
        osrm_distance_matrix_m=dist_m,
        osrm_duration_matrix_min=dur_min,
        departure_time=daytime_dep,
        enforce_curfew_windows=True,
        deadline_minutes=240,
        baseline_distance_km=280.0,
        candidates=[agra_center_load],
    )
    assert 21 in res_curfew.curfew_flagged_ids
    assert res_curfew.selected_consignments == []

    # Same load at night (17:00 UTC = 22:30 IST) passes outside curfew!
    night_dep = datetime(2026, 12, 10, 17, 0, tzinfo=timezone.utc)
    res_night = solve_pdptw_bundle(
        origin_name="Agra Outer",
        origin_lat=27.28,
        origin_lon=77.85,
        dest_name="Kanpur Outer",
        dest_lat=26.55,
        dest_lon=80.45,
        vehicle_capacity_kg=5000,
        vehicle_capacity_cbm=36.0,
        osrm_distance_matrix_m=dist_m,
        osrm_duration_matrix_min=dur_min,
        departure_time=night_dep,
        enforce_curfew_windows=True,
        deadline_minutes=600,
        baseline_distance_km=280.0,
        candidates=[agra_center_load],
    )
    assert [c.id for c in res_night.selected_consignments] == [21]
    pickup_step = next(s for s in res_night.route_steps if s["type"] == "PICKUP")
    assert pickup_step["no_entry_zone"] == "Agra"
    assert pickup_step["hub_handoff_recommended"] is True


async def test_disputes_ratings_audit_log_and_geofence_override(
    db_session: AsyncSession,
    client: AsyncClient,
    admin_user: User,
    monkeypatch,
) -> None:
    monkeypatch.setattr("app.services.geo.get_settings", lambda: Settings(osrm_base_url=""))
    monkeypatch.setattr(
        "app.api.v1.consignments.get_settings",
        lambda: Settings(
            jwt_secret="test-secret-key-at-least-32-characters-long",
            enforce_geofence=True,
            geofence_radius_meters=500.0,
            osrm_base_url="",
        ),
    )

    seller = User(
        name="V2 Seller",
        phone="+91 98111 77777",
        phone_normalized="+919811177777",
        email="v2-seller@backhaulx.in",
        password_hash=hash_password("Pass@123"),
        role=UserRole.SELLER,
    )
    driver = User(
        name="V2 Driver",
        phone="+91 98765 77777",
        phone_normalized="+919876577777",
        email="v2-driver@backhaulx.in",
        password_hash=hash_password("Pass@123"),
        role=UserRole.DRIVER,
    )
    db_session.add_all([seller, driver])
    await db_session.flush()
    db_session.add(
        DriverProfile(
            user_id=driver.id,
            license_no="UP80V2001",
            vehicle_reg="UP-80-V2-0001",
            capacity_kg=10000,
            capacity_cbm=36.0,
            kyc_status=KycStatus.VERIFIED,
        )
    )
    await db_session.commit()

    seller_tok = create_access_token(seller.id, seller.role)
    driver_tok = create_access_token(driver.id, driver.role)
    admin_tok = create_access_token(admin_user.id, admin_user.role)

    now = datetime.now(timezone.utc)
    create_res = await client.post(
        "/api/v1/consignments",
        headers={"Authorization": f"Bearer {seller_tok}"},
        json={
            "title": "Glassware Boxes",
            "weight_kg": 400,
            "length_cm": 120.0,
            "width_cm": 100.0,
            "height_cm": 150.0,
            "cargo_category": "FRAGILE",
            "pickup_name": "Agra",
            "pickup_lat": 27.1767,
            "pickup_lon": 78.0081,
            "dropoff_name": "Kanpur",
            "dropoff_lat": 26.4499,
            "dropoff_lon": 80.3319,
            "window_start": now.isoformat(),
            "window_end": (now + timedelta(hours=8)).isoformat(),
        },
    )
    assert create_res.status_code == 201
    cid = create_res.json()["id"]
    p_otp = create_res.json()["pickup_otp"]
    d_otp = create_res.json()["delivery_otp"]

    my_res = await client.get(
        "/api/v1/consignments/my",
        headers={"Authorization": f"Bearer {seller_tok}"},
    )
    assert my_res.json()[0]["volume_cbm"] == pytest.approx(1.8, rel=1e-2)
    assert my_res.json()[0]["cargo_category"] == "FRAGILE"

    match_res = await client.post(
        "/api/v1/trips/match",
        headers={"Authorization": f"Bearer {driver_tok}"},
        json={
            "origin_name": "Agra",
            "origin_lat": 27.1767,
            "origin_lon": 78.0081,
            "dest_name": "Kanpur",
            "dest_lat": 26.4499,
            "dest_lon": 80.3319,
            "vehicle_capacity_kg": 10000,
            "vehicle_capacity_cbm": 36.0,
            "deadline_minutes": 600,
        },
    )
    assert match_res.status_code == 200
    trip_id = match_res.json()["trip_id"]

    acc = await client.post(
        f"/api/v1/trips/{trip_id}/accept",
        headers={"Authorization": f"Bearer {driver_tok}"},
    )
    assert acc.status_code == 200

    # Geofence enforced: far coordinates fail with 400 GEOFENCE_VIOLATION unless Admin issues override code
    bad_geo = await client.post(
        f"/api/v1/consignments/{cid}/pickup-verify",
        headers={"Authorization": f"Bearer {driver_tok}"},
        json={"otp": p_otp, "lat": 27.5000, "lon": 78.5000},
    )
    assert bad_geo.status_code == 400
    assert bad_geo.json()["error_code"] == "GEOFENCE_VIOLATION"

    ovr = await client.post(
        f"/api/v1/admin/consignments/{cid}/geofence-override",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert ovr.status_code == 200
    override_code = ovr.json()["override_code"]

    ok_pickup = await client.post(
        f"/api/v1/consignments/{cid}/pickup-verify",
        headers={"Authorization": f"Bearer {driver_tok}"},
        json={"otp": p_otp, "lat": 27.5000, "lon": 78.5000, "override_code": override_code},
    )
    assert ok_pickup.status_code == 200

    # Raise dispute while in transit -> escrow goes ON_HOLD, deliver-verify preserves ON_HOLD
    disp = await client.post(
        "/api/v1/disputes",
        headers={"Authorization": f"Bearer {seller_tok}"},
        json={
            "consignment_id": cid,
            "reason": "DAMAGE",
            "description": "Outer crate crushed during loading.",
        },
    )
    assert disp.status_code == 201
    dispute_id = disp.json()["id"]

    deliv = await client.post(
        f"/api/v1/consignments/{cid}/deliver-verify",
        headers={"Authorization": f"Bearer {driver_tok}"},
        json={
            "otp": d_otp,
            "pod_photo_url": "/uploads/pod/0123456789abcdef0123456789abcdef.jpg",
            "lat": 26.4499,
            "lon": 80.3319,
        },
    )
    assert deliv.status_code == 200
    assert deliv.json()["settlement_status"] == "ON_HOLD"

    # Admin lists disputes & resolves with RELEASE -> settlement becomes SETTLED
    d_list = await client.get(
        "/api/v1/admin/disputes",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert d_list.status_code == 200
    assert d_list.json()[0]["pod_photo_url"].startswith(
        "/uploads/pod/0123456789abcdef0123456789abcdef.jpg?exp="
    )

    d_res = await client.patch(
        f"/api/v1/admin/disputes/{dispute_id}",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"status": "RESOLVED_RELEASE", "resolution_notes": "e-PoD clean, release payout"},
    )
    assert d_res.status_code == 200
    assert d_res.json()["settlement_status"] == "SETTLED"

    # Shipper rates driver -> updates DriverProfile.reliability_score
    rate_res = await client.post(
        f"/api/v1/consignments/{cid}/rate",
        headers={"Authorization": f"Bearer {seller_tok}"},
        json={"score": 4, "comment": "Handled carefully after pickup"},
    )
    assert rate_res.status_code == 200
    assert rate_res.json()["reliability_score"] == 4.5

    # Immutable audit log records geofence override + dispute resolution
    audits = await client.get(
        "/api/v1/admin/audit-logs",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert audits.status_code == 200
    actions = [row["action"] for row in audits.json()]
    assert "GEOFENCE_OVERRIDE_ISSUED" in actions
    assert "DISPUTE_RESOLVE" in actions


async def test_httponly_cookie_auth_csrf_and_production_redis_guard(
    db_session: AsyncSession,
    client: AsyncClient,
) -> None:
    seller = User(
        name="Cookie Seller",
        phone="+91 98111 88888",
        phone_normalized="+919811188888",
        email="cookie-seller@backhaulx.in",
        password_hash=hash_password("Pass@123"),
        role=UserRole.SELLER,
    )
    db_session.add(seller)
    await db_session.commit()

    login_res = await client.post(
        "/api/v1/auth/login",
        headers={"X-Auth-Mode": "cookie"},
        json={"phone_or_email": "cookie-seller@backhaulx.in", "password": "Pass@123"},
    )
    assert login_res.status_code == 200
    assert "bhx_access_token" in login_res.cookies
    assert "bhx_refresh_token" in login_res.cookies
    assert "bhx_csrf" in login_res.cookies

    # Cookie-authenticated GET works without Authorization header
    me_res = await client.get("/api/v1/auth/me")
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "cookie-seller@backhaulx.in"

    # Cookie-authenticated POST without X-CSRF-Token is blocked with 403 CSRF_FAILED
    csrf_block = await client.post("/api/v1/disputes", json={"consignment_id": 1, "reason": "DAMAGE", "description": "Missing CSRF"})
    assert csrf_block.status_code == 403
    assert csrf_block.json()["error_code"] == "CSRF_FAILED"

    # Cookie-only refresh works without JSON body
    ref_res = await client.post("/api/v1/auth/refresh")
    assert ref_res.status_code == 200

    # Logout clears cookies
    out_res = await client.post("/api/v1/auth/logout")
    assert out_res.status_code == 200

    # Production config rejects missing REDIS_URL when require_redis_in_production is True
    with pytest.raises(ValueError, match="REDIS_URL"):
        Settings(
            environment="production",
            jwt_secret="super-strong-production-secret-32chars!",
            bot_webhook_secret="prod-bot-secret",
            payment_webhook_secret="prod-payment-secret",
            redis_url="",
            require_redis_in_production=True,
        )
    assert get_settings() is not None
