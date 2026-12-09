"""Real-time Redis Geo telemetry store and WebSocket broadcast manager (Module 7)."""

import asyncio
from collections import defaultdict
from datetime import datetime, timezone
import json
from typing import Any

from fastapi import WebSocket
import redis.asyncio as aioredis

from app.core.config import get_settings

REDIS_GEO_KEY = "backhaulx:trips:geo"
REDIS_META_PREFIX = "backhaulx:trip:meta:"
REDIS_CHANNEL_PREFIX = "backhaulx:ws:trip:"


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class RealtimeHub:
    """Manages Redis Geo location state and active WebSocket tracking subscribers."""

    def __init__(self) -> None:
        self._connections: dict[int, set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()
        self._redis: aioredis.Redis | None = None
        self._redis_checked = False
        self._memory_geo: dict[int, dict[str, Any]] = {}

    async def get_redis(self) -> aioredis.Redis | None:
        """Lazily connect to Redis if configured and reachable; return None otherwise."""
        if self._redis is not None:
            try:
                await self._redis.ping()
                return self._redis
            except Exception:
                self._redis = None
                self._redis_checked = False

        if self._redis_checked:
            return None

        settings = get_settings()
        if not settings.redis_url:
            self._redis_checked = True
            return None

        try:
            client = aioredis.from_url(
                settings.redis_url,
                encoding="utf-8",
                decode_responses=True,
                socket_connect_timeout=1.0,
                socket_timeout=1.0,
            )
            await client.ping()
            self._redis = client
            return client
        except Exception:
            self._redis_checked = True
            return None

    async def reset_redis_cache(self) -> None:
        """Close cached Redis handle (used on shutdown or tests)."""
        client = self._redis
        self._redis = None
        self._redis_checked = False
        self._memory_geo.clear()
        if client is not None:
            try:
                await client.aclose()
            except Exception:
                # Ignore errors if the cached pool was bound to an already-closed event loop.
                pass

    async def set_trip_location(
        self,
        *,
        trip_id: int,
        lat: float,
        lon: float,
        speed_kmh: float,
        heading: float,
        eta_minutes: int,
    ) -> str:
        """Store driver GPS fix in Redis GEOADD + metadata hash (with in-memory fallback)."""
        ts = _utcnow_iso()
        payload = {
            "lat": lat,
            "lon": lon,
            "speed_kmh": speed_kmh,
            "heading": heading,
            "eta_minutes": eta_minutes,
            "timestamp": ts,
        }
        self._memory_geo[trip_id] = payload

        client = await self.get_redis()
        if client is not None:
            try:
                await client.geoadd(REDIS_GEO_KEY, (lon, lat, str(trip_id)))
                await client.hset(
                    f"{REDIS_META_PREFIX}{trip_id}",
                    mapping={k: str(v) for k, v in payload.items()},
                )
            except Exception:
                pass
        return ts

    async def get_trip_location(self, trip_id: int) -> dict[str, Any] | None:
        """Read latest trip coordinates from Redis Geo / memory cache."""
        client = await self.get_redis()
        if client is not None:
            try:
                pos = await client.geopos(REDIS_GEO_KEY, str(trip_id))
                meta = await client.hgetall(f"{REDIS_META_PREFIX}{trip_id}")
                if pos and pos[0] is not None:
                    lon, lat = pos[0]
                    return {
                        "lat": float(lat),
                        "lon": float(lon),
                        "speed_kmh": float(meta.get("speed_kmh", 0.0)),
                        "heading": float(meta.get("heading", 0.0)),
                        "eta_minutes": int(float(meta["eta_minutes"]))
                        if "eta_minutes" in meta
                        else None,
                        "timestamp": meta.get("timestamp"),
                    }
            except Exception:
                pass
        return self._memory_geo.get(trip_id)

    async def connect(self, trip_id: int, websocket: WebSocket) -> None:
        """Accept and register a WebSocket subscriber for trip_id."""
        await websocket.accept()
        async with self._lock:
            self._connections[trip_id].add(websocket)

    async def disconnect(self, trip_id: int, websocket: WebSocket) -> None:
        """Remove WebSocket subscriber for trip_id."""
        async with self._lock:
            conns = self._connections.get(trip_id)
            if conns is not None:
                conns.discard(websocket)
                if not conns:
                    self._connections.pop(trip_id, None)

    async def broadcast_event(self, trip_id: int, event: dict[str, Any]) -> None:
        """Broadcast JSON event to all connected WebSocket clients for trip_id and Redis PubSub."""
        message = json.dumps(event)

        client = await self.get_redis()
        if client is not None:
            try:
                await client.publish(f"{REDIS_CHANNEL_PREFIX}{trip_id}", message)
            except Exception:
                pass

        async with self._lock:
            targets = list(self._connections.get(trip_id, ()))

        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_text(message)
            except Exception:
                stale.append(ws)

        if stale:
            async with self._lock:
                conns = self._connections.get(trip_id)
                if conns is not None:
                    for ws in stale:
                        conns.discard(ws)

    async def broadcast_location_update(
        self,
        *,
        trip_id: int,
        lat: float,
        lon: float,
        speed_kmh: float,
        eta_minutes: int,
        timestamp: str | None = None,
    ) -> None:
        """Broadcast API_CONTRACTS.md LOCATION_UPDATE WebSocket payload."""
        await self.broadcast_event(
            trip_id,
            {
                "event": "LOCATION_UPDATE",
                "trip_id": trip_id,
                "lat": lat,
                "lon": lon,
                "speed_kmh": speed_kmh,
                "eta_minutes": eta_minutes,
                "timestamp": timestamp or _utcnow_iso(),
            },
        )

    async def broadcast_status_change(
        self,
        *,
        trip_id: int,
        consignment_id: int,
        new_status: str,
    ) -> None:
        """Broadcast API_CONTRACTS.md STATUS_CHANGE WebSocket payload."""
        await self.broadcast_event(
            trip_id,
            {
                "event": "STATUS_CHANGE",
                "consignment_id": consignment_id,
                "new_status": new_status,
                "timestamp": _utcnow_iso(),
            },
        )


realtime_hub = RealtimeHub()
