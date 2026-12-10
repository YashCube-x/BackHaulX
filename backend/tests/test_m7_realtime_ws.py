"""Module 7 tests: Redis Geo telemetry, tracking snapshot, and WebSocket /ws/track/{trip_id}."""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token, create_ws_tracking_token, hash_password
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
    outsider = User(
        name="WS Outsider",
        phone="+91 98222 55555",
        phone_normalized="+919822255555",
        email="ws-outsider@backhaulx.in",
        password_hash=hash_password("Pass@123"),
        role=UserRole.SELLER,
    )
    admin = User(
        name="WS Admin",
        phone="+91 98333 66666",
        phone_normalized="+919833366666",
        email="ws-admin@backhaulx.in",
        password_hash=hash_password("Pass@123"),
        role=UserRole.ADMIN,
    )
    driver = User(
        name="WS Driver",
        phone="+91 98765 44444",
        phone_normalized="+919876544444",
        email="ws-driver@backhaulx.in",
        password_hash=hash_password("Pass@123"),
        role=UserRole.DRIVER,
    )
    db_session.add_all([seller, outsider, admin, driver])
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

    await realtime_hub.clear_trip_location(trip.id)

    driver_token = create_access_token(driver.id, driver.role)
    seller_token = create_access_token(seller.id, seller.role)
    outsider_token = create_access_token(outsider.id, outsider.role)
    admin_token = create_access_token(admin.id, admin.role)
    other_trip_ws_token = create_ws_tracking_token(trip.id + 999)

    async def _override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    try:
        with TestClient(app) as sync_client:
            # #97: Unauthenticated, wrong-trip ws_token, and unrelated user JWT must be rejected
            with pytest.raises(Exception):
                with sync_client.websocket_connect(f"/ws/track/{trip.id}"):
                    pass

            with pytest.raises(Exception):
                with sync_client.websocket_connect(
                    f"/ws/track/{trip.id}?ws_token={other_trip_ws_token}"
                ):
                    pass

            with pytest.raises(Exception):
                with sync_client.websocket_connect(
                    f"/ws/track/{trip.id}?token={outsider_token}"
                ):
                    pass

            # Cross-origin cookie JWT must be rejected
            with pytest.raises(Exception):
                with sync_client.websocket_connect(
                    f"/ws/track/{trip.id}",
                    cookies={"bhx_access_token": seller_token},
                    headers={"origin": "https://evil.example.com"},
                ):
                    pass

            # Shipper of a consignment on the trip and ADMIN are allowed via JWT
            with sync_client.websocket_connect(
                f"/ws/track/{trip.id}?token={seller_token}"
            ) as ws_seller:
                ws_seller.send_text("ping")
                assert ws_seller.receive_text() == "pong"

            with sync_client.websocket_connect(
                f"/ws/track/{trip.id}?token={admin_token}"
            ) as ws_admin:
                ws_admin.send_text("ping")
                assert ws_admin.receive_text() == "pong"

            with sync_client.websocket_connect(
                f"/ws/track/{trip.id}?token={driver_token}"
            ) as ws:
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

            # Verify unauthenticated numeric ID is blocked while opaque tracking_code succeeds
            unauth_num = sync_client.get(f"/api/v1/consignments/{consignment.id}/track")
            assert unauth_num.status_code == 404

            trk = sync_client.get(f"/api/v1/consignments/{consignment.tracking_code}/track")
            assert trk.status_code == 200
            trk_body = trk.json()
            assert trk_body["last_lat"] == 27.1452
            assert trk_body["last_lon"] == 78.3891
            assert trk_body["ws_token"]

            with sync_client.websocket_connect(
                f"/ws/track/{trip.id}?ws_token={trk_body['ws_token']}"
            ) as ws_tok:
                snap = ws_tok.receive_json()
                assert snap["event"] == "LOCATION_UPDATE"
                assert snap["lat"] == 27.1452
                ws_tok.send_text("ping")
                assert ws_tok.receive_text() == "pong"

            with pytest.raises(Exception):
                with sync_client.websocket_connect(
                    f"/ws/track/{trip.id}?ws_token=tampered-token"
                ):
                    pass
    finally:
        app.dependency_overrides.clear()
