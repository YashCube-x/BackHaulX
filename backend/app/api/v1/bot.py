"""Optional Telegram/WhatsApp fallback bot webhook for low-spec phones (Module 12)."""

import hashlib
import hmac
import json
from typing import Any

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import normalize_phone
from app.db.base import TripStatus, UserRole
from app.db.session import get_db
from app.models.logistics import Consignment, ReturnTrip
from app.models.user import User
from app.services.realtime import realtime_hub

router = APIRouter(prefix="/bot", tags=["Bot Fallback"])


class BotWebhookPayload(BaseModel):
    """Lightweight driver messaging webhook payload."""

    sender_phone: str = Field(..., min_length=8, max_length=32)
    text: str = Field(..., min_length=1, max_length=500)


@router.post("/webhook")
async def handle_bot_webhook(
    request: Request,
    x_bot_signature: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Validate HMAC signature and process SMS/WhatsApp/Telegram fallback commands."""
    raw_body = await request.body()
    settings = get_settings()
    if not x_bot_signature:
        raise AppError(401, "MISSING_WEBHOOK_SIGNATURE", "Missing bot webhook signature.")

    expected = hmac.new(
        settings.bot_webhook_secret.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(x_bot_signature.strip(), expected):
        raise AppError(401, "INVALID_WEBHOOK_SIGNATURE", "Invalid bot webhook signature.")

    try:
        payload = BotWebhookPayload.model_validate(json.loads(raw_body.decode("utf-8")))
    except Exception as exc:
        raise AppError(422, "VALIDATION_ERROR", f"Invalid bot payload: {exc}") from exc

    phone_norm = normalize_phone(payload.sender_phone)
    user_res = await db.execute(select(User).where(User.phone_normalized == phone_norm))
    user = user_res.scalar_one_or_none()
    if user is None or user.role != UserRole.DRIVER:
        return {"ok": False, "reply": "Phone not registered as a BackHaulX driver."}

    parts = payload.text.strip().split()
    cmd = parts[0].upper()

    if cmd == "HELP":
        return {
            "ok": True,
            "reply": "Commands: STATUS <consignment_id> | LOC <trip_id> <lat> <lon>",
        }

    if cmd == "STATUS" and len(parts) >= 2 and parts[1].isdigit():
        cid = int(parts[1])
        c_res = await db.execute(select(Consignment).where(Consignment.id == cid))
        c = c_res.scalar_one_or_none()
        if c is None:
            return {"ok": False, "reply": f"Consignment #{cid} not found."}
        return {"ok": True, "reply": f"Consignment #{cid}: {c.status.value}"}

    if cmd == "LOC" and len(parts) >= 4 and parts[1].isdigit():
        trip_id = int(parts[1])
        try:
            lat = float(parts[2])
            lon = float(parts[3])
        except ValueError:
            return {"ok": False, "reply": "Invalid coordinates. Format: LOC <trip_id> <lat> <lon>"}

        t_res = await db.execute(
            select(ReturnTrip).where(ReturnTrip.id == trip_id, ReturnTrip.driver_id == user.id)
        )
        trip = t_res.scalar_one_or_none()
        if trip is None or trip.status not in {TripStatus.ASSIGNED, TripStatus.IN_PROGRESS}:
            return {"ok": False, "reply": f"Active trip #{trip_id} not found for your account."}

        ts = await realtime_hub.set_trip_location(
            trip_id=trip.id,
            lat=lat,
            lon=lon,
            speed_kmh=45.0,
            heading=0.0,
            eta_minutes=trip.eta_minutes or 60,
        )
        trip.last_lat = lat
        trip.last_lon = lon
        await db.commit()
        await realtime_hub.broadcast_location_update(
            trip_id=trip.id,
            lat=lat,
            lon=lon,
            speed_kmh=45.0,
            eta_minutes=trip.eta_minutes or 60,
            timestamp=ts,
        )
        return {"ok": True, "reply": f"Location updated for trip #{trip_id}."}

    return {"ok": False, "reply": "Unknown command. Send HELP for valid commands."}
