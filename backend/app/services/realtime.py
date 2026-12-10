"""Real-time Redis Geo telemetry store and WebSocket broadcast manager (Module 7)."""

import asyncio
from collections import defaultdict
from datetime import datetime, timezone
import json
import time
from typing import Any
from uuid import uuid4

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
        self._redis_retry_after: float = 0.0
        self._memory_geo: dict[int, dict[str, Any]] = {}
        self._instance_id = uuid4().hex
        self._pubsub_task: asyncio.Task[None] | None = None

    async def get_redis(self) -> aioredis.Redis | None:
        """Lazily connect to Redis if configured and reachable; return None otherwise."""
        if self._redis is not None:
            try:
                await self._redis.ping()
                return self._redis
            except Exception:
                self._redis = None
                self._redis_retry_after = 0.0

        settings = get_settings()
        if not settings.redis_url:
            return None

        now = time.monotonic()
        if now < self._redis_retry_after:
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
            self._redis_retry_after = 0.0
            return client
        except Exception:
            self._redis_retry_after = now + 30.0
            return None

    async def reset_redis_cache(self) -> None:
        """Close cached Redis handle (used on shutdown or tests)."""
        if self._redis is not None:
            await self._redis.aclose()
            self._redis = None
        self._redis_retry_after = 0.0
        self._memory_geo.clear()

    async def clear_trip_location(self, trip_id: int) -> None:
        """Remove cached GPS location for a trip from memory and Redis."""
        self._memory_geo.pop(trip_id, None)
        client = await self.get_redis()
        if client is not None:
            try:
                await client.zrem(REDIS_GEO_KEY, str(trip_id))
                await client.delete(f"{REDIS_META_PREFIX}{trip_id}")
            except Exception:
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

    async def get_trip_locations_batch(
        self, trip_ids: list[int]
    ) -> dict[int, dict[str, Any]]:
        """Batch-read latest coordinates for multiple trips (single Redis pipeline)."""
        if not trip_ids:
            return {}
        results: dict[int, dict[str, Any]] = {}
        client = await self.get_redis()
        if client is not None:
            try:
                pipe = client.pipeline()
                pipe.geopos(REDIS_GEO_KEY, *[str(tid) for tid in trip_ids])
                for tid in trip_ids:
                    pipe.hgetall(f"{REDIS_META_PREFIX}{tid}")
                resp = await pipe.execute()
                positions = resp[0]
                metas = resp[1:]
                for tid, pos, meta in zip(trip_ids, positions, metas):
                    if pos is not None:
                        lon, lat = pos
                        results[tid] = {
                            "lat": float(lat),
                            "lon": float(lon),
                            "speed_kmh": float(meta.get("speed_kmh", 0.0)),
                            "heading": float(meta.get("heading", 0.0)),
                            "eta_minutes": int(float(meta["eta_minutes"]))
                            if "eta_minutes" in meta
                            else None,
                            "timestamp": meta.get("timestamp"),
                        }
                return results
            except Exception:
                pass
        for tid in trip_ids:
            cached = self._memory_geo.get(tid)
            if cached is not None:
                results[tid] = cached
        return results

    async def _send_to_local(self, trip_id: int, message: str) -> None:
        async with self._lock:
            targets = list(self._connections.get(trip_id, ()))
        if not targets:
            return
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

    async def start_pubsub_listener(self) -> None:
        """Subscribe to Redis PubSub channels so multi-worker WebSocket broadcasts fan out."""
        if self._pubsub_task is not None and not self._pubsub_task.done():
            return
        client = await self.get_redis()
        if client is None:
            return

        async def _listen() -> None:
            pubsub = client.pubsub()
            try:
                await pubsub.psubscribe(f"{REDIS_CHANNEL_PREFIX}*")
                async for msg in pubsub.listen():
                    if msg.get("type") != "pmessage":
                        continue
                    channel = str(msg.get("channel") or "")
                    if not channel.startswith(REDIS_CHANNEL_PREFIX):
                        continue
                    try:
                        trip_id = int(channel.removeprefix(REDIS_CHANNEL_PREFIX))
                        payload = json.loads(msg["data"])
                    except (TypeError, ValueError, json.JSONDecodeError):
                        continue
                    if payload.get("_origin") == self._instance_id:
                        continue
                    payload.pop("_origin", None)
                    await self._send_to_local(trip_id, json.dumps(payload))
            except asyncio.CancelledError:
                raise
            except Exception:
                pass
            finally:
                try:
                    await pubsub.aclose()
                except Exception:
                    pass

        self._pubsub_task = asyncio.create_task(_listen())

    async def stop_pubsub_listener(self) -> None:
        """Stop the background Redis PubSub listener task."""
        if self._pubsub_task is not None:
            self._pubsub_task.cancel()
            try:
                await self._pubsub_task
            except (asyncio.CancelledError, Exception):
                pass
            self._pubsub_task = None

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
        """Broadcast JSON event to local WebSocket subscribers and Redis PubSub."""
        local_message = json.dumps(event)
        await self._send_to_local(trip_id, local_message)

        client = await self.get_redis()
        if client is not None:
            try:
                pubsub_payload = {**event, "_origin": self._instance_id}
                await client.publish(
                    f"{REDIS_CHANNEL_PREFIX}{trip_id}",
                    json.dumps(pubsub_payload),
                )
            except Exception:
                pass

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
