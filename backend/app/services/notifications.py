"""Outbound WhatsApp / SMS notification service abstraction (#61 / SURYANSH-05)."""

import asyncio
from datetime import datetime, timedelta, timezone
import json
import logging
from typing import Any

import httpx
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.security import normalize_phone
from app.models.logistics import NotificationLog
from app.models.user import User

logger = logging.getLogger("backhaulx.notifications")

APPROVED_TEMPLATES: dict[str, tuple[str, ...]] = {
    "BOOKING_TRACKING_LINK": ("tracking_code", "track_url"),
    "PICKUP_OTP": ("tracking_code", "otp"),
    "DELIVERY_OTP": ("tracking_code", "otp"),
    "DISPUTE_UPDATE": ("dispute_id", "status"),
}

_SENSITIVE_VAR_KEYS = frozenset({"otp", "pickup_otp", "delivery_otp", "override_code"})

_test_transport: httpx.AsyncBaseTransport | None = None
_test_outbox: list[dict[str, Any]] = []


def build_tracking_url(tracking_code: str, settings: Settings | None = None) -> str:
    """Build an absolute, clickable frontend tracking URL for SMS/WhatsApp."""
    base = (settings or get_settings()).frontend_base_url.strip().rstrip("/")
    return f"{base}/track/{tracking_code}"


def _redact_variables(variables: dict[str, Any]) -> dict[str, Any]:
    return {
        k: ("[REDACTED]" if k.lower() in _SENSITIVE_VAR_KEYS else v)
        for k, v in variables.items()
    }


def set_notification_test_transport(transport: httpx.AsyncBaseTransport | None) -> None:
    """Inject httpx.MockTransport for offline Twilio/Meta tests."""
    global _test_transport
    _test_transport = transport


def get_test_outbox() -> list[dict[str, Any]]:
    """Inspect messages captured by the in-memory test provider."""
    return list(_test_outbox)


def clear_test_outbox() -> None:
    """Reset in-memory test outbox between tests."""
    _test_outbox.clear()


def render_template(template: str, variables: dict[str, Any]) -> str:
    """Validate approved template compliance and render human-readable message body."""
    required = APPROVED_TEMPLATES.get(template)
    if required is None:
        raise AppError(422, "UNSUPPORTED_TEMPLATE", f"Unknown notification template: {template}")
    missing = [k for k in required if not str(variables.get(k, "")).strip()]
    if missing:
        raise AppError(
            422,
            "MISSING_TEMPLATE_VARIABLES",
            f"Template {template} missing fields: {', '.join(missing)}",
        )

    if template == "BOOKING_TRACKING_LINK":
        return f"BackHaulX: Consignment {variables['tracking_code']} booked. Track live: {variables['track_url']}"
    if template == "PICKUP_OTP":
        return f"BackHaulX: Pickup OTP for {variables['tracking_code']} is {variables['otp']}."
    if template == "DELIVERY_OTP":
        return f"BackHaulX: Delivery OTP for {variables['tracking_code']} is {variables['otp']}."
    return f"BackHaulX: Dispute #{variables['dispute_id']} status updated to {variables['status']}."


async def _deliver_via_provider(
    *,
    provider: str,
    channel: str,
    recipient: str,
    message: str,
    redacted_message: str,
    settings: Settings,
) -> None:
    if provider == "test":
        _test_outbox.append({"channel": channel, "recipient": recipient, "message": message})
        return
    if provider == "console":
        logger.info("[Notification:%s:%s] %s", channel, recipient, redacted_message)
        return

    if not settings.notification_live_enabled and _test_transport is None:
        raise AppError(
            403,
            "LIVE_NOTIFICATIONS_DISABLED",
            "Live SMS/WhatsApp sending is disabled in development.",
        )

    if provider == "twilio":
        sid = settings.twilio_account_sid.strip()
        token = settings.twilio_auth_token.strip()
        sender = settings.twilio_from_number.strip()
        if not (sid and token and sender):
            raise RuntimeError("Twilio credentials are not configured.")
        to_addr = f"whatsapp:{recipient}" if channel == "WHATSAPP" else recipient
        from_addr = f"whatsapp:{sender}" if channel == "WHATSAPP" and not sender.startswith("whatsapp:") else sender
        async with httpx.AsyncClient(transport=_test_transport, timeout=8.0, auth=(sid, token)) as client:
            resp = await client.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
                data={"From": from_addr, "To": to_addr, "Body": message},
            )
            if resp.status_code >= 400:
                raise RuntimeError(f"Twilio HTTP {resp.status_code}: {resp.text[:160]}")
        return

    if provider == "meta":
        wa_token = settings.meta_whatsapp_token.strip()
        phone_id = settings.meta_phone_number_id.strip()
        if not (wa_token and phone_id):
            raise RuntimeError("Meta WhatsApp credentials are not configured.")
        async with httpx.AsyncClient(transport=_test_transport, timeout=8.0) as client:
            resp = await client.post(
                f"https://graph.facebook.com/v20.0/{phone_id}/messages",
                headers={"Authorization": f"Bearer {wa_token}"},
                json={
                    "messaging_product": "whatsapp",
                    "to": recipient.lstrip("+"),
                    "type": "text",
                    "text": {"body": message},
                },
            )
            if resp.status_code >= 400:
                raise RuntimeError(f"Meta WhatsApp HTTP {resp.status_code}: {resp.text[:160]}")
        return

    raise RuntimeError(f"Unsupported notification provider: {provider}")


async def _resolve_user_consent(
    db: AsyncSession,
    *,
    recipient: str,
    user_id: int | None,
    consent_granted: bool | None,
) -> bool:
    if consent_granted is not None:
        return bool(consent_granted)
    if user_id is not None:
        opt_in = (
            await db.execute(select(User.notification_opt_in).where(User.id == user_id))
        ).scalar_one_or_none()
        if opt_in is not None:
            return bool(opt_in)
    norm_phone = normalize_phone(recipient)
    opt_in_by_phone = (
        await db.execute(
            select(User.notification_opt_in).where(
                or_(User.phone_normalized == norm_phone, User.phone == recipient)
            )
        )
    ).scalar_one_or_none()
    if opt_in_by_phone is not None:
        return bool(opt_in_by_phone)
    return True


async def dispatch_notification(
    db: AsyncSession,
    *,
    recipient: str,
    channel: str,
    template: str,
    variables: dict[str, Any],
    consignment_id: int | None = None,
    user_id: int | None = None,
    consent_granted: bool | None = None,
    max_attempts: int = 3,
    retry_backoff_seconds: float | None = None,
    settings: Settings | None = None,
) -> NotificationLog:
    """Validate template, consent & hourly rate limits, then send with retry & DB logging."""
    cfg = settings or get_settings()
    provider = cfg.notification_provider.strip().lower()
    norm_channel = channel.strip().upper()
    if norm_channel not in {"SMS", "WHATSAPP"}:
        raise AppError(422, "INVALID_CHANNEL", "Notification channel must be SMS or WHATSAPP.")

    body_text = render_template(template, variables)
    redacted_vars = _redact_variables(variables)
    redacted_text = render_template(template, redacted_vars)
    payload_str = json.dumps({"text": redacted_text, "variables": redacted_vars}, sort_keys=True)

    resolved_consent = await _resolve_user_consent(
        db,
        recipient=recipient,
        user_id=user_id,
        consent_granted=consent_granted,
    )
    if not resolved_consent:
        entry = NotificationLog(
            consignment_id=consignment_id,
            recipient=recipient,
            channel=norm_channel,
            template=template,
            payload_json=payload_str,
            provider=provider,
            status="SUPPRESSED",
            attempts=0,
            error_message="Recipient opted out or missing transactional consent.",
        )
        db.add(entry)
        await db.flush()
        return entry

    one_hour_ago = datetime.now(timezone.utc) - timedelta(hours=1)
    recent_count = (
        await db.execute(
            select(func.count(NotificationLog.id)).where(
                NotificationLog.recipient == recipient,
                NotificationLog.status == "SENT",
                NotificationLog.created_at >= one_hour_ago,
            )
        )
    ).scalar_one()
    if recent_count >= max(1, cfg.notification_rate_limit_per_hour):
        entry = NotificationLog(
            consignment_id=consignment_id,
            recipient=recipient,
            channel=norm_channel,
            template=template,
            payload_json=payload_str,
            provider=provider,
            status="RATE_LIMITED",
            attempts=0,
            error_message="Hourly recipient notification rate limit exceeded.",
        )
        db.add(entry)
        await db.flush()
        return entry

    base_backoff = (
        0.0
        if retry_backoff_seconds is None and (_test_transport is not None or provider in {"test", "console"})
        else (0.5 if retry_backoff_seconds is None else max(0.0, retry_backoff_seconds))
    )

    attempts = 0
    last_error: str | None = None
    total_attempts = max(1, max_attempts)
    for attempt in range(1, total_attempts + 1):
        attempts = attempt
        try:
            await _deliver_via_provider(
                provider=provider,
                channel=norm_channel,
                recipient=recipient,
                message=body_text,
                redacted_message=redacted_text,
                settings=cfg,
            )
            entry = NotificationLog(
                consignment_id=consignment_id,
                recipient=recipient,
                channel=norm_channel,
                template=template,
                payload_json=payload_str,
                provider=provider,
                status="SENT",
                attempts=attempts,
                error_message=None,
            )
            db.add(entry)
            await db.flush()
            return entry
        except AppError as exc:
            last_error = exc.message
            break
        except Exception as exc:
            last_error = str(exc)
            if base_backoff > 0 and attempt < total_attempts:
                await asyncio.sleep(min(4.0, base_backoff * (2 ** (attempt - 1))))

    entry = NotificationLog(
        consignment_id=consignment_id,
        recipient=recipient,
        channel=norm_channel,
        template=template,
        payload_json=payload_str,
        provider=provider,
        status="FAILED",
        attempts=attempts,
        error_message=(last_error or "Unknown notification failure")[:500],
    )
    db.add(entry)
    await db.flush()
    return entry
