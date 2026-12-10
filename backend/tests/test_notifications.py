"""Tests for outbound WhatsApp / SMS notification service abstraction (#61)."""

import httpx
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.security import create_access_token, hash_password
from app.db.base import UserRole
from app.models.logistics import NotificationLog
from app.models.user import User
from app.services.notifications import (
    clear_test_outbox,
    dispatch_notification,
    get_test_outbox,
    set_notification_test_transport,
)


async def test_notification_templates_consent_ratelimit_and_admin_log(
    db_session: AsyncSession,
    client: AsyncClient,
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
    db_session.add(admin)
    await db_session.commit()

    # 1. Valid template in test mode captures message in-memory (no network call).
    ok = await dispatch_notification(
        db_session,
        recipient="+919811199101",
        channel="WHATSAPP",
        template="DELIVERY_OTP",
        variables={"tracking_code": "BHX-TEST1234", "otp": "9421"},
    )
    assert ok.status == "SENT"
    assert len(get_test_outbox()) == 1

    # 2. Missing consent blocks unsolicited notification cleanly.
    sup = await dispatch_notification(
        db_session,
        recipient="+919811199101",
        channel="SMS",
        template="PICKUP_OTP",
        variables={"tracking_code": "BHX-TEST1234", "otp": "1234"},
        consent_granted=False,
    )
    assert sup.status == "SUPPRESSED"
    assert len(get_test_outbox()) == 1

    # 3. Rate limit caps bursts per recipient per hour.
    cfg_tight = Settings(notification_provider="test", notification_rate_limit_per_hour=1)
    limited = await dispatch_notification(
        db_session,
        recipient="+919811199101",
        channel="SMS",
        template="PICKUP_OTP",
        variables={"tracking_code": "BHX-TEST1234", "otp": "5678"},
        settings=cfg_tight,
    )
    assert limited.status == "RATE_LIMITED"
    await db_session.commit()

    a_token = create_access_token(user_id=admin.id, role=UserRole.ADMIN)
    res = await client.get(
        "/api/v1/admin/notifications",
        headers={"Authorization": f"Bearer {a_token}"},
    )
    assert res.status_code == 200
    items = res.json()
    assert len(items) == 3
    assert {i["status"] for i in items} == {"SENT", "SUPPRESSED", "RATE_LIMITED"}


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
            variables={"tracking_code": "BHX-RETRY999", "track_url": "/track/BHX-RETRY999"},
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
            variables={"tracking_code": "BHX-LIVE0001", "track_url": "/track/BHX-LIVE0001"},
            settings=twilio_cfg,
        )
        assert blocked.status == "FAILED"
        assert "disabled" in (blocked.error_message or "").lower()
    finally:
        set_notification_test_transport(None)
        await db_session.commit()

    rows = (await db_session.execute(select(NotificationLog))).scalars().all()
    assert len(rows) == 2
