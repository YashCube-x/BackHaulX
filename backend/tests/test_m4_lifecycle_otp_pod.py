"""Module 4 tests: consignment creation, strict state transitions, OTP lockout, e-PoD & end-to-end journey."""

from datetime import datetime, timedelta, timezone
from pathlib import Path

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import create_access_token
from app.models.user import User


async def test_state_machine_otp_pod_and_full_journey(
    client: AsyncClient,
    admin_user: User,
    tmp_path: Path,
    monkeypatch,
) -> None:
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path / "uploads"))
    get_settings.cache_clear()

    from app.services import geo

    async def _offline_route(waypoints, *, allow_network=True):
        return await geo.fetch_osrm_route(waypoints, allow_network=False)

    monkeypatch.setattr("app.api.v1.trips.fetch_osrm_route", _offline_route)

    # 1. Register seller & driver
    s_res = await client.post(
        "/api/v1/auth/register",
        json={
            "name": "Agra Seller",
            "phone": "+91 98111 77777",
            "email": "e2e-seller@backhaulx.in",
            "password": "Password@123",
            "role": "SELLER",
        },
    )
    assert s_res.status_code == 201
    seller_token = s_res.json()["access_token"]

    d_res = await client.post(
        "/api/v1/auth/register",
        json={
            "name": "E2E Driver",
            "phone": "+91 98765 77777",
            "email": "e2e-driver@backhaulx.in",
            "password": "Password@123",
            "role": "DRIVER",
        },
    )
    assert d_res.status_code == 201
    driver_id = d_res.json()["user_id"]
    driver_token = d_res.json()["access_token"]

    # 2. Driver uploads KYC doc and submits KYC -> Admin verifies
    up_kyc = await client.post(
        "/api/v1/uploads",
        data={"purpose": "KYC_DOC"},
        files={"file": ("dl.pdf", b"%PDF-1.4\n1 0 obj\n%%EOF", "application/pdf")},
        headers={"Authorization": f"Bearer {driver_token}"},
    )
    assert up_kyc.status_code == 200
    kyc_url = up_kyc.json()["url"]

    kyc_sub = await client.post(
        "/api/v1/drivers/kyc",
        json={
            "license_no": "UP80E2E9999",
            "vehicle_reg": "UP-80-BT-9999",
            "capacity_kg": 7000,
            "doc_url": kyc_url,
        },
        headers={"Authorization": f"Bearer {driver_token}"},
    )
    assert kyc_sub.status_code == 200

    admin_token = create_access_token(admin_user.id, admin_user.role)
    adm_kyc = await client.patch(
        f"/api/v1/admin/drivers/{driver_id}/kyc",
        json={"status": "VERIFIED"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert adm_kyc.status_code == 200 and adm_kyc.json()["kyc_status"] == "VERIFIED"

    # 3. Seller books consignment
    now = datetime.now(timezone.utc)
    c_res = await client.post(
        "/api/v1/consignments",
        json={
            "title": "Footwear Cartons Agra->Kanpur",
            "weight_kg": 1100,
            "pickup_name": "Sikandra, Agra",
            "pickup_lat": 27.2102,
            "pickup_lon": 77.9511,
            "dropoff_name": "Fazalganj, Kanpur",
            "dropoff_lat": 26.4622,
            "dropoff_lon": 80.3055,
            "window_start": now.isoformat(),
            "window_end": (now + timedelta(hours=8)).isoformat(),
        },
        headers={"Authorization": f"Bearer {seller_token}"},
    )
    assert c_res.status_code == 201
    cid = c_res.json()["id"]
    tracking_code = c_res.json()["tracking_code"]
    assert tracking_code.startswith("BHX-") and len(tracking_code) == 12
    pickup_otp = c_res.json()["pickup_otp"]
    delivery_otp = c_res.json()["delivery_otp"]
    assert len(pickup_otp) == 4 and len(delivery_otp) == 4

    my_res = await client.get(
        "/api/v1/consignments/my",
        headers={"Authorization": f"Bearer {seller_token}"},
    )
    assert my_res.status_code == 200
    assert len(my_res.json()) == 1
    assert my_res.json()[0]["pickup_name"] == "Sikandra, Agra"

    # 4. Invalid state jump CREATED -> DELIVERED fails with 400
    bad_jump = await client.post(
        f"/api/v1/consignments/{cid}/deliver-verify",
        json={
            "otp": delivery_otp,
            "pod_photo_url": "/uploads/pod/fake.jpg",
            "lat": 26.4622,
            "lon": 80.3055,
        },
        headers={"Authorization": f"Bearer {driver_token}"},
    )
    assert bad_jump.status_code == 400

    # 5. Match + Accept trip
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
        headers={"Authorization": f"Bearer {driver_token}"},
    )
    assert match_res.status_code == 200
    trip_id = match_res.json()["trip_id"]
    assert len(match_res.json()["matched_consignments"]) == 1

    acc_res = await client.post(
        f"/api/v1/trips/{trip_id}/accept",
        headers={"Authorization": f"Bearer {driver_token}"},
    )
    assert acc_res.status_code == 200

    # 6. Invalid jump ASSIGNED -> DELIVERED fails with 400 INVALID_STATE_TRANSITION
    skip_pickup = await client.post(
        f"/api/v1/consignments/{cid}/deliver-verify",
        json={
            "otp": delivery_otp,
            "pod_photo_url": "/uploads/pod/fake.jpg",
            "lat": 26.4622,
            "lon": 80.3055,
        },
        headers={"Authorization": f"Bearer {driver_token}"},
    )
    assert skip_pickup.status_code == 400
    assert skip_pickup.json()["error_code"] == "INVALID_STATE_TRANSITION"

    # 7. Wrong Pickup OTP returns 403
    wrong_otp = "0000" if pickup_otp != "0000" else "9999"
    bad_p = await client.post(
        f"/api/v1/consignments/{cid}/pickup-verify",
        json={"otp": wrong_otp, "lat": 27.2102, "lon": 77.9511},
        headers={"Authorization": f"Bearer {driver_token}"},
    )
    assert bad_p.status_code == 403
    assert bad_p.json()["error_code"] == "OTP_INVALID"

    # Correct Pickup OTP transitions to PICKED_UP
    ok_p = await client.post(
        f"/api/v1/consignments/{cid}/pickup-verify",
        json={"otp": pickup_otp, "lat": 27.2102, "lon": 77.9511},
        headers={"Authorization": f"Bearer {driver_token}"},
    )
    assert ok_p.status_code == 200
    assert ok_p.json() == {"status": "PICKED_UP"}

    # 8. GPS stream transitions PICKED_UP -> IN_TRANSIT
    loc_res = await client.post(
        f"/api/v1/trips/{trip_id}/location",
        json={"lat": 27.1591, "lon": 78.3957, "speed_kmh": 58.0, "heading": 112.0},
        headers={"Authorization": f"Bearer {driver_token}"},
    )
    assert loc_res.status_code == 200

    # 9. Upload e-PoD photo -> verify Delivery OTP
    up_pod = await client.post(
        "/api/v1/uploads",
        data={"purpose": "POD_PHOTO"},
        files={"file": ("pod.jpg", b"\xff\xd8\xff\xe0\x00\x10JFIF", "image/jpeg")},
        headers={"Authorization": f"Bearer {driver_token}"},
    )
    assert up_pod.status_code == 200
    pod_url = up_pod.json()["url"]

    ok_d = await client.post(
        f"/api/v1/consignments/{cid}/deliver-verify",
        json={
            "otp": delivery_otp,
            "pod_photo_url": pod_url,
            "lat": 26.4622,
            "lon": 80.3055,
        },
        headers={"Authorization": f"Bearer {driver_token}"},
    )
    assert ok_d.status_code == 200
    assert ok_d.json() == {"status": "DELIVERED", "settlement_status": "SETTLED"}

    # 10. Numeric ID enumeration is blocked unauthenticated; opaque tracking_code works publicly
    unauth_num = await client.get(f"/api/v1/consignments/{cid}/track")
    assert unauth_num.status_code == 404

    auth_num = await client.get(
        f"/api/v1/consignments/{cid}/track",
        headers={"Authorization": f"Bearer {seller_token}"},
    )
    assert auth_num.status_code == 200

    trk = await client.get(f"/api/v1/consignments/{tracking_code.lower()}/track")
    assert trk.status_code == 200
    tjson = trk.json()
    assert tjson["tracking_code"] == tracking_code
    assert tjson["ws_token"]
    assert tjson["status"] == "DELIVERED"
    assert tjson["trip_id"] == trip_id
    assert tjson["driver_name"] == "E2E Driver"
    assert tjson["vehicle_reg"] == "UP-80-BT-9999"
    assert tjson["route_polyline"]

    # 11. Shipper's /consignments/my includes signed pod_photo_url readable by browser <img>
    my_res = await client.get(
        "/api/v1/consignments/my",
        headers={"Authorization": f"Bearer {seller_token}"},
    )
    assert my_res.status_code == 200
    my_item = next(item for item in my_res.json() if item["id"] == cid)
    signed_pod = my_item["pod_photo_url"]
    assert signed_pod is not None
    assert signed_pod.startswith(pod_url)
    assert "sig=" in signed_pod and "exp=" in signed_pod

    pod_fetch = await client.get(signed_pod)
    assert pod_fetch.status_code == 200

    get_settings.cache_clear()
