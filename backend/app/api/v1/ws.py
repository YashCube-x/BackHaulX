"""WebSocket live tracking endpoint /ws/track/{trip_id} (Module 7)."""

import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import (
    ACCESS_COOKIE_NAME,
    decode_access_token,
    is_token_revoked,
    verify_ws_tracking_token,
)
from app.db.base import TripStatus, UserRole
from app.db.session import get_db
from app.models.logistics import Consignment, ReturnTrip
from app.services.realtime import realtime_hub

router = APIRouter(tags=["WebSocket"])


async def _load_trip_and_shipper_ids(
    websocket: WebSocket, trip_id: int
) -> tuple[ReturnTrip | None, set[int]]:
    db_gen_fn = websocket.app.dependency_overrides.get(get_db, get_db)
    db_gen = db_gen_fn()
    try:
        db = await anext(db_gen)
        trip_res = await db.execute(select(ReturnTrip).where(ReturnTrip.id == trip_id))
        trip = trip_res.scalar_one_or_none()
        if trip is None:
            return None, set()
        shipper_res = await db.execute(
            select(Consignment.shipper_id).where(Consignment.assigned_trip_id == trip_id)
        )
        return trip, {int(row[0]) for row in shipper_res.all()}
    finally:
        await db_gen.aclose()


@router.websocket("/ws/track/{trip_id}")
async def track_trip_websocket(websocket: WebSocket, trip_id: int) -> None:
    """Stream real-time LOCATION_UPDATE and STATUS_CHANGE events for a trip."""
    token = websocket.query_params.get("token")
    ws_token = websocket.query_params.get("ws_token")
    if not token and ws_token is None:
        cookie_token = websocket.cookies.get(ACCESS_COOKIE_NAME)
        if cookie_token:
            origin = websocket.headers.get("origin")
            if origin and origin not in get_settings().cors_origins:
                await websocket.close(code=1008, reason="Cross-origin WebSocket rejected")
                return
            token = cookie_token

    token_payload: dict | None = None
    if token:
        try:
            token_payload = decode_access_token(token)
            if await is_token_revoked(token_payload.get("jti")):
                await websocket.close(code=1008, reason="Token revoked")
                return
        except AppError:
            await websocket.close(code=1008, reason="Invalid authentication token")
            return

    has_valid_ws_token = False
    if ws_token is not None:
        if not verify_ws_tracking_token(ws_token, trip_id):
            await websocket.close(code=1008, reason="Invalid tracking token")
            return
        has_valid_ws_token = True

    trip, shipper_ids = await _load_trip_and_shipper_ids(websocket, trip_id)

    if trip is None:
        await websocket.close(code=1008, reason="Trip not found")
        return

    sub = str(token_payload.get("sub")) if token_payload is not None else None
    role = token_payload.get("role") if token_payload is not None else None
    is_admin = role == UserRole.ADMIN.value
    is_trip_driver = sub is not None and str(trip.driver_id) == sub
    is_trip_shipper = sub is not None and sub.isdigit() and int(sub) in shipper_ids

    # Unstarted/private trip offers require the owning driver or an ADMIN JWT.
    if trip.status not in {TripStatus.ASSIGNED, TripStatus.IN_PROGRESS}:
        if not (is_admin or is_trip_driver):
            await websocket.close(code=1008, reason="Trip tracking unavailable")
            return
    elif not (has_valid_ws_token or is_admin or is_trip_driver or is_trip_shipper):
        await websocket.close(
            code=1008,
            reason="Authentication or valid tracking token required",
        )
        return

    await realtime_hub.connect(trip_id, websocket)
    try:
        # Send immediate snapshot if truck GPS coordinates exist.
        live = await realtime_hub.get_trip_location(trip_id)
        lat = live["lat"] if live else trip.last_lat
        lon = live["lon"] if live else trip.last_lon
        if lat is not None and lon is not None:
            await websocket.send_json(
                {
                    "event": "LOCATION_UPDATE",
                    "trip_id": trip_id,
                    "lat": lat,
                    "lon": lon,
                    "speed_kmh": float(
                        live["speed_kmh"] if live else (trip.last_speed_kmh or 0.0)
                    ),
                    "eta_minutes": int(
                        live["eta_minutes"]
                        if (live and live.get("eta_minutes") is not None)
                        else (trip.eta_minutes or 0)
                    ),
                    "timestamp": (
                        live["timestamp"]
                        if (live and live.get("timestamp"))
                        else (
                            trip.last_location_at.strftime("%Y-%m-%dT%H:%M:%SZ")
                            if trip.last_location_at
                            else trip.updated_at.strftime("%Y-%m-%dT%H:%M:%SZ")
                        )
                    ),
                }
            )

        while True:
            try:
                msg = await asyncio.wait_for(websocket.receive_text(), timeout=30.0)
                if msg.strip().lower() == "ping":
                    await websocket.send_text("pong")
            except asyncio.TimeoutError:
                # Server-side heartbeat keeps connection alive without blocking shutdown.
                await websocket.send_json({"event": "HEARTBEAT", "trip_id": trip_id})
    except WebSocketDisconnect:
        pass
    finally:
        await realtime_hub.disconnect(trip_id, websocket)
