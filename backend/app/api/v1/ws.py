"""WebSocket live tracking endpoint /ws/track/{trip_id} (Module 7)."""

import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from app.core.errors import AppError
from app.core.security import (
    decode_access_token,
    is_token_revoked,
    verify_ws_tracking_token,
)
from app.db.base import TripStatus, UserRole
from app.db.session import get_db
from app.models.logistics import ReturnTrip
from app.services.realtime import realtime_hub

router = APIRouter(tags=["WebSocket"])


async def _load_trip(websocket: WebSocket, trip_id: int) -> ReturnTrip | None:
    db_gen_fn = websocket.app.dependency_overrides.get(get_db, get_db)
    db_gen = db_gen_fn()
    try:
        db = await anext(db_gen)
        res = await db.execute(select(ReturnTrip).where(ReturnTrip.id == trip_id))
        return res.scalar_one_or_none()
    finally:
        await db_gen.aclose()


@router.websocket("/ws/track/{trip_id}")
async def track_trip_websocket(websocket: WebSocket, trip_id: int) -> None:
    """Stream real-time LOCATION_UPDATE and STATUS_CHANGE events for a trip."""
    token = websocket.query_params.get("token")
    ws_token = websocket.query_params.get("ws_token")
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

    if ws_token is not None and not verify_ws_tracking_token(ws_token, trip_id):
        await websocket.close(code=1008, reason="Invalid tracking token")
        return

    trip = await _load_trip(websocket, trip_id)

    if trip is None:
        await websocket.close(code=1008, reason="Trip not found")
        return

    # Public tracking applies only once a trip is ASSIGNED or IN_PROGRESS;
    # unstarted/private trip offers require the owning driver or an ADMIN token.
    if trip.status not in {TripStatus.ASSIGNED, TripStatus.IN_PROGRESS}:
        is_allowed = token_payload is not None and (
            token_payload.get("role") == UserRole.ADMIN.value
            or str(trip.driver_id) == str(token_payload.get("sub"))
        )
        if not is_allowed:
            await websocket.close(code=1008, reason="Trip tracking unavailable")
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
