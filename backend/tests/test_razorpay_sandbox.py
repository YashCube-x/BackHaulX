"""Tests for Razorpay / RazorpayX sandbox checkout, payouts, retries, and safety guards (#59)."""

from datetime import datetime, timedelta, timezone
import json

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import _DEV_PAYMENT_SECRET, Settings, get_settings
from app.core.errors import AppError
from app.core.security import create_access_token, hash_password
from app.db.base import (
    ConsignmentStatus,
    DisputeReason,
    DisputeStatus,
    EscrowEventType,
    SettlementStatus,
    UserRole,
)
from app.db.types import point_ewkt
from app.models.logistics import Consignment, DisputeClaim, EscrowLedgerEntry, PaymentOrder
from app.models.user import User
from app.services.escrow import record_escrow_event
from app.services.razorpay_client import (
    compute_checkout_signature,
    create_razorpay_order,
    dispatch_razorpayx_payout,
    get_checkout_signing_secret,
    set_razorpay_test_transport,
)


async def test_razorpay_sandbox_checkout_verify_and_payout_retry(
    db_session: AsyncSession,
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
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
    other_cons = Consignment(
        shipper_id=seller.id,
        title="Other Expensive Freight",
        weight_kg=1200.0,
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
        market_rate_inr=8000.0,
        offered_rate=4200.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="3333",
        delivery_otp="4444",
        settlement_status=SettlementStatus.PENDING,
    )
    db_session.add_all([cons, other_cons])
    await db_session.flush()

    # Simulate booking-time canonical escrow lock already present for cons.
    await record_escrow_event(
        db_session,
        event_type=EscrowEventType.SHIPPER_ESCROW_LOCK,
        amount_inr=cons.offered_rate,
        consignment_id=cons.id,
        user_id=seller.id,
        idempotency_key=f"escrow-lock:consignment:{cons.id}",
        metadata={"title": cons.title},
    )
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

    # Order persisted in DB bound to consignment and amount.
    persisted = (
        await db_session.execute(
            select(PaymentOrder).where(PaymentOrder.order_id == order["order_id"])
        )
    ).scalar_one_or_none()
    assert persisted is not None
    assert persisted.consignment_id == cons.id
    assert persisted.amount_paise == 180000

    # Signature forged with hardcoded repo dev constant must fail.
    forged_sig = compute_checkout_signature(order["order_id"], "pay_sandbox_123", _DEV_PAYMENT_SECRET)
    forged_verify = await client.post(
        "/api/v1/payments/checkout/verify",
        json={
            "consignment_id": cons.id,
            "razorpay_order_id": order["order_id"],
            "razorpay_payment_id": "pay_sandbox_123",
            "razorpay_signature": forged_sig,
        },
        headers={"Authorization": f"Bearer {s_token}"},
    )
    assert forged_verify.status_code == 401
    assert forged_verify.json()["error_code"] == "INVALID_PAYMENT_SIGNATURE"

    # Replaying a valid order against another consignment must fail.
    secret = get_checkout_signing_secret()
    valid_sig = compute_checkout_signature(order["order_id"], "pay_sandbox_123", secret)
    replay_verify = await client.post(
        "/api/v1/payments/checkout/verify",
        json={
            "consignment_id": other_cons.id,
            "razorpay_order_id": order["order_id"],
            "razorpay_payment_id": "pay_sandbox_123",
            "razorpay_signature": valid_sig,
        },
        headers={"Authorization": f"Bearer {s_token}"},
    )
    assert replay_verify.status_code == 422
    assert replay_verify.json()["error_code"] == "ORDER_CONSIGNMENT_MISMATCH"

    # Amount mismatch check.
    persisted.amount_paise = 100
    await db_session.commit()
    amt_mismatch = await client.post(
        "/api/v1/payments/checkout/verify",
        json={
            "consignment_id": cons.id,
            "razorpay_order_id": order["order_id"],
            "razorpay_payment_id": "pay_sandbox_123",
            "razorpay_signature": valid_sig,
        },
        headers={"Authorization": f"Bearer {s_token}"},
    )
    assert amt_mismatch.status_code == 422
    assert amt_mismatch.json()["error_code"] == "ORDER_AMOUNT_MISMATCH"

    persisted.amount_paise = 180000
    await db_session.commit()

    # Valid verify succeeds and reuses the single booking-time SHIPPER_ESCROW_LOCK row.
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

    lock_rows = (
        await db_session.execute(
            select(EscrowLedgerEntry).where(
                EscrowLedgerEntry.consignment_id == cons.id,
                EscrowLedgerEntry.event_type == EscrowEventType.SHIPPER_ESCROW_LOCK,
            )
        )
    ).scalars().all()
    assert len(lock_rows) == 1
    assert lock_rows[0].gateway_ref == "pay_sandbox_123"

    # simulate_failure is blocked outside test environment.
    monkeypatch.setenv("ENVIRONMENT", "production")
    get_settings.cache_clear()
    try:
        prod_sim = await client.post(
            f"/api/v1/payments/payouts/{cons.id}/retry",
            json={"event_type": "DRIVER_ADVANCE_60", "simulate_failure": True},
            headers={"Authorization": f"Bearer {a_token}"},
        )
        assert prod_sim.status_code == 403
        assert prod_sim.json()["error_code"] == "SIMULATE_FAILURE_TEST_ONLY"
    finally:
        monkeypatch.setenv("ENVIRONMENT", "test")
        get_settings.cache_clear()

    # Failed payout in test mode logs failure row without settling.
    fail_payout = await client.post(
        f"/api/v1/payments/payouts/{cons.id}/retry",
        json={"event_type": "DRIVER_ADVANCE_60", "simulate_failure": True},
        headers={"Authorization": f"Bearer {a_token}"},
    )
    assert fail_payout.status_code == 502

    # Retry succeeds and records COMPLETED ledger entry; second retry short-circuits before gateway.
    gateway_calls: list[str] = []

    def payout_handler(req: httpx.Request) -> httpx.Response:
        gateway_calls.append(str(req.url))
        return httpx.Response(
            200,
            content=json.dumps({"id": "pout_mock_001", "status": "processed"}),
        )

    set_razorpay_test_transport(httpx.MockTransport(payout_handler))
    monkeypatch.setenv("RAZORPAY_KEY_ID", "rzp_test_key")
    monkeypatch.setenv("RAZORPAY_KEY_SECRET", "rzp_test_secret")
    monkeypatch.setenv("RAZORPAY_ACCOUNT_NUMBER", "2323230001")
    get_settings.cache_clear()
    try:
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
        assert ok_payout_1.json()["status"] == "processed"
        assert ok_payout_2.status_code == 200
        assert ok_payout_2.json()["status"] == "duplicate_ignored"
        assert ok_payout_2.json()["attempts"] == 0
        assert ok_payout_1.json()["ledger_id"] == ok_payout_2.json()["ledger_id"]
        assert len(gateway_calls) == 1
    finally:
        set_razorpay_test_transport(None)
        monkeypatch.delenv("RAZORPAY_KEY_ID", raising=False)
        monkeypatch.delenv("RAZORPAY_KEY_SECRET", raising=False)
        monkeypatch.delenv("RAZORPAY_ACCOUNT_NUMBER", raising=False)
        get_settings.cache_clear()

    # ON_HOLD / open dispute guard blocks DRIVER_SETTLEMENT_40 payout retry.
    cons.settlement_status = SettlementStatus.ON_HOLD
    db_session.add(
        DisputeClaim(
            consignment_id=cons.id,
            raised_by_user_id=seller.id,
            reason=DisputeReason.DAMAGE,
            description="Damaged carton reported during delivery",
            status=DisputeStatus.OPEN,
        )
    )
    await db_session.commit()

    held_payout = await client.post(
        f"/api/v1/payments/payouts/{cons.id}/retry",
        json={"event_type": "DRIVER_SETTLEMENT_40", "simulate_failure": False},
        headers={"Authorization": f"Bearer {a_token}"},
    )
    assert held_payout.status_code == 409
    assert held_payout.json()["error_code"] == "SETTLEMENT_ON_HOLD"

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
            _env_file=None,
            razorpay_key_id="rzp_test_key",
            razorpay_key_secret="rzp_test_secret",
            razorpay_mode="sandbox",
            razorpay_live_enabled=False,
        )
        res = await create_razorpay_order(consignment_id=10, amount_inr=1500.0, settings=cfg)
        assert res["order_id"] == "order_mock_001"
        assert len(calls) == 1

        # Sandbox mode rejects live rzp_live_* keys.
        live_key_in_sandbox = Settings(
            _env_file=None,
            razorpay_key_id="rzp_live_danger123",
            razorpay_key_secret="rzp_live_secret",
            razorpay_mode="sandbox",
            razorpay_live_enabled=False,
        )
        with pytest.raises(AppError) as exc_key:
            await create_razorpay_order(
                consignment_id=10,
                amount_inr=1500.0,
                settings=live_key_in_sandbox,
            )
        assert exc_key.value.status_code == 403
        assert exc_key.value.error_code == "LIVE_KEY_IN_SANDBOX_BLOCKED"

        # Live mode blocked unless explicitly enabled.
        blocked = Settings(_env_file=None, razorpay_mode="live", razorpay_live_enabled=False)
        with pytest.raises(AppError) as exc:
            await create_razorpay_order(consignment_id=10, amount_inr=1500.0, settings=blocked)
        assert exc.value.status_code == 403
        assert exc.value.error_code == "LIVE_PAYMENTS_DISABLED"

        # Production rejects missing razorpay_key_secret.
        prod_no_secret = Settings(
            _env_file=None,
            environment="production",
            jwt_secret="prod-jwt-secret-must-be-at-least-32-chars",
            bot_webhook_secret="prod-bot-secret-1234",
            payment_webhook_secret="prod-pay-secret-1234",
            razorpay_key_secret="",
        )
        with pytest.raises(AppError) as exc_sec:
            get_checkout_signing_secret(prod_no_secret)
        assert exc_sec.value.status_code == 500
        assert exc_sec.value.error_code == "RAZORPAY_SECRET_UNCONFIGURED"

        # simulate_failure in non-test environment raises 403.
        dev_cfg = Settings(_env_file=None, environment="development", razorpay_mode="sandbox")
        with pytest.raises(AppError) as exc_sim:
            await dispatch_razorpayx_payout(
                consignment_id=10,
                amount_inr=500.0,
                idempotency_key="k1",
                simulate_failure=True,
                settings=dev_cfg,
            )
        assert exc_sim.value.status_code == 403
        assert exc_sim.value.error_code == "SIMULATE_FAILURE_TEST_ONLY"
    finally:
        set_razorpay_test_transport(None)
