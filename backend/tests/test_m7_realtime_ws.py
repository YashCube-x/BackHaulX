"""Module 7 tests: Redis Geo telemetry, tracking snapshot, and WebSocket /ws/track/{trip_id}."""

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token, hash_password
from app.db.base import ConsignmentStatus, KycStatus, SettlementStatus, TripStatus, UserRole
from app.db.session import get_db
from app.main import app
from app.models.logistics import Consignment, ReturnTrip
from app.models.user import DriverProfile, User
from app.services.geo import encode_polyline
from app.services.realtime import realtime_hub


async def test_websocket_receives_location_and_status_events(
    db_session: AsyncSession,
    client: AsyncClient,
) -> None:
    await realtime_hub.reset_redis_cache()

    seller = User(
        name="WS Seller",
        phone="+91 98111 44444",
        phone_normalized="+919811144444",
        email="ws-seller@backhaulx.in",
        password_hash=hash_password("Pass@123"),
        role=UserRole.SELLER,
    )
    driver = User(
        name="WS Driver",
        phone="+91 98765 44444",
        phone_normalized="+919876544444",
        email="ws-driver@backhaulx.in",
        password_hash=hash_password("Pass@123"),
        role=UserRole.DRIVER,
    )
    db_session.add_all([seller, driver])
    await db_session.flush()
    db_session.add(
        DriverProfile(
            user_id=driver.id,
            license_no="UP80WS1234",
            vehicle_reg="UP-80-WS-4444",
            capacity_kg=7000,
            doc_url="/uploads/kyc/ws.pdf",
            kyc_status=KycStatus.VERIFIED,
        )
    )
    trip = ReturnTrip(
        driver_id=driver.id,
        origin_name="Agra",
        origin_lat=27.1767,
        origin_lon=78.0081,
        dest_name="Kanpur",
        dest_lat=26.4499,
        dest_lon=80.3319,
        vehicle_capacity_kg=7000,
        deadline_minutes=600,
        status=TripStatus.ASSIGNED,
        route_polyline=encode_polyline([(27.1767, 78.0081), (26.4499, 80.3319)]),
        baseline_distance_km=290.0,
        baseline_duration_min=330.0,
    )
    db_session.add(trip)
    await db_session.flush()

    now = datetime.now(timezone.utc)
    consignment = Consignment(
        shipper_id=seller.id,
        title="Tracked Load",
        weight_kg=500,
        pickup_name="Agra",
        pickup_lat=27.1767,
        pickup_lon=78.0081,
        dropoff_name="Kanpur",
        dropoff_lat=26.4499,
        dropoff_lon=80.3319,
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=3000.0,
        offered_rate=1500.0,
        status=ConsignmentStatus.ASSIGNED,
        pickup_otp="2468",
        delivery_otp="1357",
        assigned_trip_id=trip.id,
        settlement_status=SettlementStatus.ADVANCE_PAID,
    )
    db_session.add(consignment)
    await db_session.commit()

    driver_token = create_access_token(driver.id, driver.role)

    async def _override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    try:
        with TestClient(app) as sync_client:
            with sync_client.websocket_connect(f"/ws/track/{trip.id}") as ws:
                ws.send_text("ping")
                assert ws.receive_text() == "pong"

                gps = sync_client.post(
                    f"/api/v1/trips/{trip.id}/location",
                    json={"lat": 27.1452, "lon": 78.3891, "speed_kmh": 54.0, "heading": 108.0},
                    headers={"Authorization": f"Bearer {driver_token}"},
                )
                assert gps.status_code == 200
                ev = ws.receive_json()
                assert ev["event"] == "LOCATION_UPDATE"
                assert ev["trip_id"] == trip.id
                assert ev["lat"] == 27.1452
                assert ev["lon"] == 78.3891

                pickup = sync_client.post(
                    f"/api/v1/consignments/{consignment.id}/pickup-verify",
                    json={"otp": "2468", "lat": 27.1767, "lon": 78.0081},
                    headers={"Authorization": f"Bearer {driver_token}"},
                )
                assert pickup.status_code == 200
                ev2 = ws.receive_json()
                assert ev2["event"] == "STATUS_CHANGE"
                assert ev2["consignment_id"] == consignment.id
                assert ev2["new_status"] == "PICKED_UP"

            # Verify REST tracking snapshot reflects live coordinates while override is active
            trk = sync_client.get(f"/api/v1/consignments/{consignment.id}/track")
            assert trk.status_code == 200
            assert trk.json()["last_lat"] == 27.1452
            assert trk.json()["last_lon"] == 78.3891
    finally:
        app.dependency_overrides.clear()
