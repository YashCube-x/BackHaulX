"""Tests for Razorpay / RazorpayX sandbox checkout, payouts, retries, and live safety guard (#59)."""

from datetime import datetime, timedelta, timezone
import json

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import create_access_token, hash_password
from app.db.base import ConsignmentStatus, SettlementStatus, UserRole
from app.db.types import point_ewkt
from app.models.logistics import Consignment, EscrowLedgerEntry
from app.models.user import User
from app.services.razorpay_client import (
    compute_checkout_signature,
    create_razorpay_order,
    set_razorpay_test_transport,
)


async def test_razorpay_sandbox_checkout_verify_and_payout_retry(
    db_session: AsyncSession,
    client: AsyncClient,
) -> None:
    seller = User(
        name="Rzp Seller",
        phone="+91 98111 77881",
        phone_normalized="+919811177881",
        email="rzp-seller@backhaulx.in",
        password_hash=hash_password("Seller@2026"),
        role=UserRole.SELLER,
    )
    admin = User(
        name="Rzp Admin",
        phone="+91 98111 77882",
        phone_normalized="+919811177882",
        email="rzp-admin@backhaulx.in",
        password_hash=hash_password("Admin@2026"),
        role=UserRole.ADMIN,
    )
    db_session.add_all([seller, admin])
    await db_session.flush()

    now = datetime.now(timezone.utc)
    cons = Consignment(
        shipper_id=seller.id,
        title="Razorpay Freight",
        weight_kg=600.0,
        pickup_name="Agra",
        pickup_lat=27.1767,
        pickup_lon=78.0081,
        dropoff_name="Kanpur",
        dropoff_lat=26.4499,
        dropoff_lon=80.3319,
        pickup_geom=point_ewkt(78.0081, 27.1767),
        dropoff_geom=point_ewkt(80.3319, 26.4499),
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=4000.0,
        offered_rate=1800.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="1111",
        delivery_otp="2222",
        settlement_status=SettlementStatus.PENDING,
    )
    db_session.add(cons)
    await db_session.commit()

    s_token = create_access_token(user_id=seller.id, role=UserRole.SELLER)
    a_token = create_access_token(user_id=admin.id, role=UserRole.ADMIN)

    order_res = await client.post(
        "/api/v1/payments/checkout/order",
        json={"consignment_id": cons.id},
        headers={"Authorization": f"Bearer {s_token}"},
    )
    assert order_res.status_code == 200
    order = order_res.json()
    assert order["order_id"].startswith("order_sandbox_")
    assert order["amount_paise"] == 180000
    assert order["mode"] == "sandbox"

    bad_verify = await client.post(
        "/api/v1/payments/checkout/verify",
        json={
            "consignment_id": cons.id,
            "razorpay_order_id": order["order_id"],
            "razorpay_payment_id": "pay_sandbox_123",
            "razorpay_signature": "bad_signature_000000",
        },
        headers={"Authorization": f"Bearer {s_token}"},
    )
    assert bad_verify.status_code == 401
    assert bad_verify.json()["error_code"] == "INVALID_PAYMENT_SIGNATURE"

    from app.core.config import get_settings

    secret = get_settings().payment_webhook_secret
    valid_sig = compute_checkout_signature(order["order_id"], "pay_sandbox_123", secret)
    ok_verify = await client.post(
        "/api/v1/payments/checkout/verify",
        json={
            "consignment_id": cons.id,
            "razorpay_order_id": order["order_id"],
            "razorpay_payment_id": "pay_sandbox_123",
            "razorpay_signature": valid_sig,
        },
        headers={"Authorization": f"Bearer {s_token}"},
    )
    assert ok_verify.status_code == 200
    assert ok_verify.json()["verified"] is True

    # Failed payout logs failure row without settling.
    fail_payout = await client.post(
        f"/api/v1/payments/payouts/{cons.id}/retry",
        json={"event_type": "DRIVER_ADVANCE_60", "simulate_failure": True},
        headers={"Authorization": f"Bearer {a_token}"},
    )
    assert fail_payout.status_code == 502

    # Retry succeeds and records idempotent COMPLETED ledger entry.
    ok_payout_1 = await client.post(
        f"/api/v1/payments/payouts/{cons.id}/retry",
        json={"event_type": "DRIVER_ADVANCE_60", "simulate_failure": False},
        headers={"Authorization": f"Bearer {a_token}"},
    )
    ok_payout_2 = await client.post(
        f"/api/v1/payments/payouts/{cons.id}/retry",
        json={"event_type": "DRIVER_ADVANCE_60", "simulate_failure": False},
        headers={"Authorization": f"Bearer {a_token}"},
    )
    assert ok_payout_1.status_code == 200
    assert ok_payout_2.status_code == 200
    assert ok_payout_1.json()["ledger_id"] == ok_payout_2.json()["ledger_id"]

    rows = (
        await db_session.execute(
            select(EscrowLedgerEntry).where(EscrowLedgerEntry.consignment_id == cons.id)
        )
    ).scalars().all()
    assert len([r for r in rows if r.status == "FAILED"]) == 1


async def test_razorpay_http_mock_and_live_guard() -> None:
    calls: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(str(req.url))
        return httpx.Response(
            200,
            content=json.dumps({"id": "order_mock_001", "amount": 150000, "currency": "INR"}),
        )

    set_razorpay_test_transport(httpx.MockTransport(handler))
    try:
        cfg = Settings(
            razorpay_key_id="rzp_test_key",
            razorpay_key_secret="rzp_test_secret",
            razorpay_mode="sandbox",
            razorpay_live_enabled=False,
        )
        res = await create_razorpay_order(consignment_id=10, amount_inr=1500.0, settings=cfg)
        assert res["order_id"] == "order_mock_001"
        assert len(calls) == 1

        blocked = Settings(razorpay_mode="live", razorpay_live_enabled=False)
        with pytest.raises(AppError) as exc:
            await create_razorpay_order(consignment_id=10, amount_inr=1500.0, settings=blocked)
        assert exc.value.status_code == 403
        assert exc.value.error_code == "LIVE_PAYMENTS_DISABLED"
    finally:
        set_razorpay_test_transport(None)
