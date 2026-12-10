"""Tests for outbound WhatsApp / SMS notification service abstraction (#61)."""

from datetime import datetime, timedelta, timezone
import logging

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings, get_settings
from app.core.security import create_access_token, hash_password
from app.db.base import UserRole
from app.models.logistics import NotificationLog
from app.models.user import User
from app.services.notifications import (
    build_tracking_url,
    clear_test_outbox,
    dispatch_notification,
    get_test_outbox,
    set_notification_test_transport,
)
from app.tasks import dispatch_notification_task, run_dispatch_notification, set_task_session_factory
from app.worker import celery_app


async def test_notification_templates_consent_redaction_ratelimit_and_admin_log(
    db_session: AsyncSession,
    client: AsyncClient,
    caplog: pytest.LogCaptureFixture,
) -> None:
    clear_test_outbox()
    admin = User(
        name="Notif Admin",
        phone="+91 98111 99100",
        phone_normalized="+919811199100",
        email="notif-admin@backhaulx.in",
        password_hash=hash_password("Admin@2026"),
        role=UserRole.ADMIN,
    )
    opted_out_user = User(
        name="Opted Out Seller",
        phone="+91 98111 99105",
        phone_normalized="+919811199105",
        email="optedout@backhaulx.in",
        password_hash=hash_password("Seller@2026"),
        role=UserRole.SELLER,
        notification_opt_in=False,
    )
    db_session.add_all([admin, opted_out_user])
    await db_session.commit()

    # 1. Valid OTP template delivers real OTP to outbox, but redacts OTP in DB payload_json.
    ok = await dispatch_notification(
        db_session,
        recipient="+919811199101",
        channel="WHATSAPP",
        template="DELIVERY_OTP",
        variables={"tracking_code": "BHX-TEST1234", "otp": "9421"},
    )
    assert ok.status == "SENT"
    assert "9421" not in ok.payload_json
    assert "[REDACTED]" in ok.payload_json
    assert len(get_test_outbox()) == 1
    assert "9421" in get_test_outbox()[0]["message"]

    # 1b. Console provider redacts OTP in application logs too.
    console_cfg = Settings(_env_file=None, notification_provider="console")
    with caplog.at_level(logging.INFO, logger="backhaulx.notifications"):
        console_log = await dispatch_notification(
            db_session,
            recipient="+919811199109",
            channel="SMS",
            template="PICKUP_OTP",
            variables={"tracking_code": "BHX-CONSOLE1", "otp": "8182"},
            settings=console_cfg,
        )
    assert console_log.status == "SENT"
    assert "8182" not in console_log.payload_json
    assert "8182" not in caplog.text
    assert "[REDACTED]" in caplog.text

    # 2. User-level notification_opt_in=False automatically suppresses notification.
    sup = await dispatch_notification(
        db_session,
        recipient="+919811199105",
        channel="SMS",
        template="PICKUP_OTP",
        variables={"tracking_code": "BHX-TEST1234", "otp": "7391"},
        user_id=opted_out_user.id,
    )
    assert sup.status == "SUPPRESSED"
    assert "7391" not in sup.payload_json
    assert len(get_test_outbox()) == 1

    # 3. Rate limit caps bursts per recipient per hour.
    cfg_tight = Settings(
        _env_file=None,
        notification_provider="test",
        notification_rate_limit_per_hour=1,
    )
    limited = await dispatch_notification(
        db_session,
        recipient="+919811199101",
        channel="SMS",
        template="PICKUP_OTP",
        variables={"tracking_code": "BHX-TEST1234", "otp": "6482"},
        settings=cfg_tight,
    )
    assert limited.status == "RATE_LIMITED"
    assert "6482" not in limited.payload_json
    await db_session.commit()

    a_token = create_access_token(user_id=admin.id, role=UserRole.ADMIN)
    res = await client.get(
        "/api/v1/admin/notifications",
        headers={"Authorization": f"Bearer {a_token}"},
    )
    assert res.status_code == 200
    items = res.json()
    assert len(items) == 4
    assert {i["status"] for i in items} == {"SENT", "SUPPRESSED", "RATE_LIMITED"}


async def test_booking_enqueues_absolute_track_url_and_celery_task(
    db_session: AsyncSession,
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    clear_test_outbox()
    seller = User(
        name="Booking Seller",
        phone="+91 98111 99120",
        phone_normalized="+919811199120",
        email="booking-notif@backhaulx.in",
        password_hash=hash_password("Seller@2026"),
        role=UserRole.SELLER,
        notification_opt_in=True,
    )
    db_session.add(seller)
    await db_session.commit()

    monkeypatch.setenv("FRONTEND_BASE_URL", "https://app.backhaulx.in/")
    get_settings.cache_clear()
    try:
        assert (
            build_tracking_url("BHX-ABCD1234")
            == "https://app.backhaulx.in/track/BHX-ABCD1234"
        )
        s_token = create_access_token(user_id=seller.id, role=UserRole.SELLER)
        now = datetime.now(timezone.utc)
        res = await client.post(
            "/api/v1/consignments",
            json={
                "title": "Auto Parts Box",
                "weight_kg": 450,
                "pickup_name": "Agra",
                "pickup_lat": 27.1767,
                "pickup_lon": 78.0081,
                "dropoff_name": "Kanpur",
                "dropoff_lat": 26.4499,
                "dropoff_lon": 80.3319,
                "window_start": now.isoformat(),
                "window_end": (now + timedelta(hours=8)).isoformat(),
            },
            headers={"Authorization": f"Bearer {s_token}"},
        )
        assert res.status_code == 201
        tracking_code = res.json()["tracking_code"]

        outbox = get_test_outbox()
        assert len(outbox) == 1
        assert f"https://app.backhaulx.in/track/{tracking_code}" in outbox[0]["message"]

        # Also verify Celery task coroutine & task registration.
        assert "backhaulx.tasks.dispatch_notification" in celery_app.tasks
        assert dispatch_notification_task.max_retries == 3

        session_factory = async_sessionmaker(
            bind=db_session.bind,
            class_=AsyncSession,
            expire_on_commit=False,
        )
        set_task_session_factory(session_factory)
        try:
            task_res = await run_dispatch_notification(
                recipient="+919811199121",
                channel="SMS",
                template="DISPUTE_UPDATE",
                variables={"dispute_id": "42", "status": "UNDER_REVIEW"},
            )
            assert task_res["status"] == "SENT"
        finally:
            set_task_session_factory(None)
    finally:
        monkeypatch.delenv("FRONTEND_BASE_URL", raising=False)
        get_settings.cache_clear()


async def test_notification_provider_retries_failure_logging_and_live_guard(
    db_session: AsyncSession,
) -> None:
    calls: list[str] = []

    def flaky_handler(req: httpx.Request) -> httpx.Response:
        calls.append(str(req.url))
        if len(calls) < 2:
            return httpx.Response(503, text="upstream busy")
        return httpx.Response(201, text='{"sid":"SM123"}')

    set_notification_test_transport(httpx.MockTransport(flaky_handler))
    try:
        twilio_cfg = Settings(
            _env_file=None,
            notification_provider="twilio",
            notification_live_enabled=False,
            twilio_account_sid="AC_TEST",
            twilio_auth_token="AUTH_TEST",
            twilio_from_number="+15005550006",
        )
        retried = await dispatch_notification(
            db_session,
            recipient="+919811199102",
            channel="SMS",
            template="BOOKING_TRACKING_LINK",
            variables={
                "tracking_code": "BHX-RETRY999",
                "track_url": "https://app.backhaulx.in/track/BHX-RETRY999",
            },
            max_attempts=3,
            settings=twilio_cfg,
        )
        assert retried.status == "SENT"
        assert retried.attempts == 2
        assert len(calls) == 2

        # Live kill-switch blocks real HTTP calls when no test transport is mounted.
        set_notification_test_transport(None)
        blocked = await dispatch_notification(
            db_session,
            recipient="+919811199103",
            channel="WHATSAPP",
            template="BOOKING_TRACKING_LINK",
            variables={
                "tracking_code": "BHX-LIVE0001",
                "track_url": "https://app.backhaulx.in/track/BHX-LIVE0001",
            },
            settings=twilio_cfg,
        )
        assert blocked.status == "FAILED"
        assert "disabled" in (blocked.error_message or "").lower()
    finally:
        set_notification_test_transport(None)
        await db_session.commit()

    rows = (await db_session.execute(select(NotificationLog))).scalars().all()
    assert len(rows) == 2
