"""Modules 10, 11, 12 & full OpenAPI contract tests."""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import create_access_token, hash_password
from app.db.base import ConsignmentStatus, EscrowEventType, SettlementStatus, TripStatus, UserRole
from app.models.logistics import Consignment, EscrowLedgerEntry, ReturnTrip
from app.models.user import DriverProfile, User


async def test_openapi_exposes_all_contract_endpoints(client: AsyncClient) -> None:
    res = await client.get("/openapi.json")
    assert res.status_code == 200
    paths = res.json()["paths"]

    required = [
        ("/api/v1/auth/register", "post"),
        ("/api/v1/auth/login", "post"),
        ("/api/v1/drivers/kyc", "post"),
        ("/api/v1/admin/drivers/{id}/kyc", "patch"),
        ("/api/v1/uploads", "post"),
        ("/api/v1/consignments/quote", "post"),
        ("/api/v1/consignments", "post"),
        ("/api/v1/consignments/my", "get"),
        ("/api/v1/consignments/{id}/track", "get"),
        ("/api/v1/trips/match", "post"),
        ("/api/v1/trips/{trip_id}/accept", "post"),
        ("/api/v1/trips/{trip_id}/decline", "post"),
        ("/api/v1/trips/{trip_id}/location", "post"),
        ("/api/v1/consignments/{id}/pickup-verify", "post"),
        ("/api/v1/consignments/{id}/deliver-verify", "post"),
        ("/api/v1/admin/control-tower", "get"),
        ("/api/v1/payments/webhook", "post"),
        ("/api/v1/payments/consignments/{id}/invoice", "get"),
        ("/api/v1/hub/scans", "post"),
        ("/api/v1/bot/webhook", "post"),
    ]
    for path, method in required:
        assert path in paths, f"Missing path {path}"
        assert method in paths[path], f"Missing {method.upper()} on {path}"


async def test_admin_control_tower_escrow_idempotency_hub_and_bot(
    db_session: AsyncSession,
    client: AsyncClient,
    admin_user: User,
) -> None:
    seller = User(
        name="M10 Seller",
        phone="+91 98111 55555",
        phone_normalized="+919811155555",
        email="m10-seller@backhaulx.in",
        password_hash=hash_password("Pass@123"),
        role=UserRole.SELLER,
    )
    driver = User(
        name="M10 Driver",
        phone="+91 98765 55555",
        phone_normalized="+919876555555",
        email="m10-driver@backhaulx.in",
        password_hash=hash_password("Pass@123"),
        role=UserRole.DRIVER,
    )
    hub_staff = User(
        name="Sikandra Hub Staff",
        phone="+91 90000 55555",
        phone_normalized="+919000055555",
        email="m12-hub@backhaulx.in",
        password_hash=hash_password("Pass@123"),
        role=UserRole.HUB_STAFF,
    )
    db_session.add_all([seller, driver, hub_staff])
    await db_session.flush()
    db_session.add(
        DriverProfile(
            user_id=driver.id,
            license_no="UP80M10",
            vehicle_reg="UP-80-CT-0010",
            capacity_kg=7000,
            kyc_status="VERIFIED",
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
        gross_billing_inr=1800.0,
        net_profit_inr=1600.0,
    )
    db_session.add(trip)
    await db_session.flush()

    now = datetime.now(timezone.utc)
    consignment = Consignment(
        shipper_id=seller.id,
        title="Control Tower Cargo",
        weight_kg=800,
        pickup_name="Agra",
        pickup_lat=27.1767,
        pickup_lon=78.0081,
        dropoff_name="Kanpur",
        dropoff_lat=26.4499,
        dropoff_lon=80.3319,
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=3600.0,
        offered_rate=1800.0,
        status=ConsignmentStatus.ASSIGNED,
        pickup_otp="1234",
        delivery_otp="5678",
        assigned_trip_id=trip.id,
        settlement_status=SettlementStatus.PENDING,
    )
    db_session.add(consignment)
    await db_session.commit()

    admin_token = create_access_token(admin_user.id, admin_user.role)
    seller_token = create_access_token(seller.id, seller.role)
    hub_token = create_access_token(hub_staff.id, hub_staff.role)

    # Module 10: Admin control tower + RBAC guard
    forbidden = await client.get(
        "/api/v1/admin/control-tower",
        headers={"Authorization": f"Bearer {seller_token}"},
    )
    assert forbidden.status_code == 403

    ct = await client.get(
        "/api/v1/admin/control-tower",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert ct.status_code == 200
    ct_json = ct.json()
    assert ct_json["metrics"]["total_consignments"] == 1
    assert ct_json["trips"][0]["route_geojson"]["type"] == "LineString"
    assert ct_json["trips"][0]["buffer_geojson"]["type"] == "Polygon"
    assert ct_json["consignments"][0]["shipper_name"] == "M10 Seller"

    # Module 11: Idempotent payment webhook + GST Invoice
    settings = get_settings()
    wh_payload = {
        "idempotency_key": "rzpx-evt-001",
        "event_type": EscrowEventType.DRIVER_ADVANCE_60.value,
        "amount_inr": 1080.0,
        "consignment_id": consignment.id,
        "trip_id": trip.id,
        "user_id": driver.id,
        "gateway_ref": "payout_123",
    }
    raw_wh = json.dumps(wh_payload).encode("utf-8")
    sig = hmac.new(
        settings.payment_webhook_secret.encode("utf-8"), raw_wh, hashlib.sha256
    ).hexdigest()

    bad_wh = await client.post(
        "/api/v1/payments/webhook",
        content=raw_wh,
        headers={"Content-Type": "application/json", "X-BackHaulX-Signature": "bad"},
    )
    assert bad_wh.status_code == 401

    ok_wh1 = await client.post(
        "/api/v1/payments/webhook",
        content=raw_wh,
        headers={"Content-Type": "application/json", "X-BackHaulX-Signature": sig},
    )
    ok_wh2 = await client.post(
        "/api/v1/payments/webhook",
        content=raw_wh,
        headers={"Content-Type": "application/json", "X-BackHaulX-Signature": sig},
    )
    assert ok_wh1.status_code == 200 and ok_wh1.json()["status"] == "processed"
    assert ok_wh2.status_code == 200 and ok_wh2.json()["status"] == "duplicate_ignored"

    ledger_rows = (
        await db_session.execute(
            select(EscrowLedgerEntry).where(
                EscrowLedgerEntry.idempotency_key == "rzpx-evt-001"
            )
        )
    ).scalars().all()
    assert len(ledger_rows) == 1

    inv = await client.get(
        f"/api/v1/payments/consignments/{consignment.id}/invoice",
        headers={"Authorization": f"Bearer {seller_token}"},
    )
    assert inv.status_code == 200
    assert inv.json()["sac_code"] == "996511"
    assert inv.json()["total_invoice_inr"] == 1800.0

    # Module 12: Micro-Hub scan + Bot webhook signature validation
    scan = await client.post(
        "/api/v1/hub/scans",
        json={
            "consignment_id": consignment.id,
            "hub_name": "Sikandra Dhaba Hub",
            "scan_type": "SCAN_IN",
            "lat": 27.21,
            "lon": 77.95,
        },
        headers={"Authorization": f"Bearer {hub_token}"},
    )
    assert scan.status_code == 201

    bot_payload = json.dumps(
        {"sender_phone": "+91 98765 55555", "text": f"STATUS {consignment.id}"}
    ).encode("utf-8")
    bot_sig = hmac.new(
        settings.bot_webhook_secret.encode("utf-8"), bot_payload, hashlib.sha256
    ).hexdigest()

    bad_bot = await client.post(
        "/api/v1/bot/webhook",
        content=bot_payload,
        headers={"Content-Type": "application/json", "X-Bot-Signature": "wrong"},
    )
    assert bad_bot.status_code == 401

    ok_bot = await client.post(
        "/api/v1/bot/webhook",
        content=bot_payload,
        headers={"Content-Type": "application/json", "X-Bot-Signature": bot_sig},
    )
    assert ok_bot.status_code == 200
    assert "ASSIGNED" in ok_bot.json()["reply"]

    # Module 10: Admin manual release/reassignment
    re = await client.post(
        f"/api/v1/admin/consignments/{consignment.id}/reassign",
        json={"new_trip_id": None, "reason": "Driver breakdown"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert re.status_code == 200
    assert re.json()["status"] == "CREATED"
    assert re.json()["assigned_trip_id"] is None

    await db_session.refresh(trip)
    assert trip.status == TripStatus.CANCELLED
    assert trip.gross_billing_inr == 0.0

    # Payment webhook rejects mismatched amount and stale timestamps
    bad_amt_payload = json.dumps(
        {
            "idempotency_key": "rzpx-evt-bad-amt",
            "event_type": EscrowEventType.DRIVER_SETTLEMENT_40.value,
            "amount_inr": 9999.0,
            "consignment_id": consignment.id,
        }
    ).encode("utf-8")
    bad_amt_sig = hmac.new(
        settings.payment_webhook_secret.encode("utf-8"), bad_amt_payload, hashlib.sha256
    ).hexdigest()
    bad_amt = await client.post(
        "/api/v1/payments/webhook",
        content=bad_amt_payload,
        headers={"Content-Type": "application/json", "X-BackHaulX-Signature": bad_amt_sig},
    )
    assert bad_amt.status_code == 422
    assert bad_amt.json()["error_code"] == "INVALID_WEBHOOK_AMOUNT"

    stale_ts = await client.post(
        "/api/v1/payments/webhook",
        content=bad_amt_payload,
        headers={
            "Content-Type": "application/json",
            "X-BackHaulX-Signature": bad_amt_sig,
            "X-Webhook-Timestamp": "1000000",
        },
    )
    assert stale_ts.status_code == 401
    assert stale_ts.json()["error_code"] == "STALE_WEBHOOK_TIMESTAMP"
