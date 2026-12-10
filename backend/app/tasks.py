"""Idempotent Celery background tasks and worker health reporting (#57)."""

import asyncio
from collections.abc import Callable, Coroutine
from typing import Any, TypeVar

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.base import ConsignmentStatus, TripStatus
from app.db.session import AsyncSessionLocal
from app.models.logistics import Consignment, ReturnTrip
from app.services.expiration import expire_stale_consignments
from app.services.geo import decode_polyline, prune_corridor_consignments
from app.services.state_machine import ensure_consignment_transition
from app.worker import celery_app

_T = TypeVar("_T")
_session_factory_override: Callable[[], AsyncSession] | None = None


def set_task_session_factory(factory: Callable[[], AsyncSession] | None) -> None:
    """Allow isolated async session injection in tests without mutating global engine."""
    global _session_factory_override
    _session_factory_override = factory


def _open_session() -> AsyncSession:
    if _session_factory_override is not None:
        return _session_factory_override()
    return AsyncSessionLocal()


def _run_async(coro: Coroutine[Any, Any, _T]) -> _T:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)
    raise RuntimeError("Celery task runner cannot run inside an already active event loop.")


async def run_expiration_sweep() -> dict[str, Any]:
    """Run idempotent expiration sweep in an isolated async DB session."""
    async with _open_session() as db:
        expired_ids = await expire_stale_consignments(db)
        return {"expired_count": len(expired_ids), "expired_ids": expired_ids}


async def run_proactive_corridor_match() -> dict[str, Any]:
    """Tag CREATED consignments inside active trip corridors as CORRIDOR_MATCHED idempotently."""
    async with _open_session() as db:
        trips_res = await db.execute(
            select(ReturnTrip).where(
                ReturnTrip.status.in_([TripStatus.MATCHED, TripStatus.ASSIGNED])
            )
        )
        trips = trips_res.scalars().all()
        if not trips:
            return {"trips_scanned": 0, "matched_count": 0, "matched_ids": []}

        matched_ids: list[int] = []
        seen: set[int] = set()
        for trip in trips:
            if not trip.route_polyline:
                continue
            pts = decode_polyline(trip.route_polyline)
            if len(pts) < 2:
                continue
            candidates = await prune_corridor_consignments(
                db,
                route_points=pts,
                buffer_meters=float(trip.buffer_meters or 15_000),
                vehicle_capacity_kg=float(trip.vehicle_capacity_kg or 7000.0),
                vehicle_capacity_cbm=float(trip.vehicle_capacity_cbm or 36.0),
            )
            for item in candidates:
                if item.id in seen or item.status != ConsignmentStatus.CREATED:
                    continue
                ensure_consignment_transition(item.status, ConsignmentStatus.CORRIDOR_MATCHED)
                item.status = ConsignmentStatus.CORRIDOR_MATCHED
                seen.add(item.id)
                matched_ids.append(item.id)

        if matched_ids:
            await db.commit()
        return {
            "trips_scanned": len(trips),
            "matched_count": len(matched_ids),
            "matched_ids": matched_ids,
        }


@celery_app.task(
    name="backhaulx.tasks.expire_stale_consignments",
    bind=True,
    max_retries=3,
    default_retry_delay=30,
    autoretry_for=(SQLAlchemyError, OSError),
    retry_backoff=True,
)
def expire_stale_consignments_task(self: Any) -> dict[str, Any]:
    """Scheduled task expiring stale unassigned consignments."""
    return _run_async(run_expiration_sweep())


@celery_app.task(
    name="backhaulx.tasks.proactive_corridor_match",
    bind=True,
    max_retries=3,
    default_retry_delay=30,
    autoretry_for=(SQLAlchemyError, OSError),
    retry_backoff=True,
)
def proactive_corridor_match_task(self: Any) -> dict[str, Any]:
    """Scheduled task proactively tagging corridor-eligible consignments."""
    return _run_async(run_proactive_corridor_match())


def get_worker_health() -> dict[str, Any]:
    """Return Celery broker configuration, registered tasks, and Beat schedule summary."""
    settings = get_settings()
    # Ensure task module registration is always included when queried from FastAPI.
    registered = sorted(
        name for name in celery_app.tasks.keys() if name.startswith("backhaulx.")
    )
    beat_schedule = {
        name: {
            "task": entry["task"],
            "schedule_seconds": entry["schedule"],
        }
        for name, entry in (celery_app.conf.beat_schedule or {}).items()
    }
    return {
        "broker_configured": bool(settings.effective_celery_broker_url),
        "always_eager": bool(celery_app.conf.task_always_eager),
        "registered_tasks": registered,
        "beat_schedule": beat_schedule,
    }
