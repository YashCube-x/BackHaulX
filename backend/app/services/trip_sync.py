"""Shared ReturnTrip synchronization helpers (location streaming & financial/status recalc)."""

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import ConsignmentStatus, TripStatus
from app.models.logistics import Consignment, ReturnTrip
from app.services.geo import HIGHWAY_AVG_KMH, ROAD_CIRCUITY_FACTOR, haversine_km
from app.services.realtime import realtime_hub


async def recalculate_trip_after_consignment_change(
    db: AsyncSession,
    trip: ReturnTrip,
) -> None:
    """Recompute ReturnTrip totals and status after a consignment is cancelled or reassigned."""
    res = await db.execute(
        select(Consignment).where(Consignment.assigned_trip_id == trip.id)
    )
    remaining = list(res.scalars().all())
    if not remaining:
        trip.gross_billing_inr = 0.0
        trip.detour_km = 0.0
        trip.detour_cost_inr = 0.0
        trip.net_profit_inr = 0.0
        trip.advance_60_pct_inr = 0.0
        if trip.status in {TripStatus.MATCHED, TripStatus.ASSIGNED, TripStatus.IN_PROGRESS}:
            trip.status = TripStatus.CANCELLED
        return

    gross = round(sum(c.offered_rate for c in remaining), 2)
    trip.gross_billing_inr = gross
    trip.net_profit_inr = round(gross - trip.detour_cost_inr, 2)
    trip.advance_60_pct_inr = round(gross * 0.60, 2)
    if all(
        c.status in {ConsignmentStatus.DELIVERED, ConsignmentStatus.SETTLED}
        for c in remaining
    ):
        trip.status = TripStatus.COMPLETED


async def record_trip_location(
    db: AsyncSession,
    trip: ReturnTrip,
    *,
    lat: float,
    lon: float,
    speed_kmh: float,
    heading: float,
) -> None:
    """Persist GPS fix, advance PICKED_UP -> IN_TRANSIT, and broadcast real-time events."""
    remain_km = (
        haversine_km(lat, lon, trip.dest_lat, trip.dest_lon) * ROAD_CIRCUITY_FACTOR
    )
    effective_speed = max(speed_kmh, HIGHWAY_AVG_KMH * 0.6)
    eta_minutes = max(1, int(round((remain_km / effective_speed) * 60.0)))

    ts = await realtime_hub.set_trip_location(
        trip_id=trip.id,
        lat=lat,
        lon=lon,
        speed_kmh=speed_kmh,
        heading=heading,
        eta_minutes=eta_minutes,
    )

    trip.last_lat = lat
    trip.last_lon = lon
    trip.last_speed_kmh = speed_kmh
    trip.last_heading = heading
    trip.last_location_at = datetime.now(timezone.utc)
    trip.eta_minutes = eta_minutes
    if trip.status == TripStatus.ASSIGNED:
        trip.status = TripStatus.IN_PROGRESS

    cons_res = await db.execute(
        select(Consignment).where(
            Consignment.assigned_trip_id == trip.id,
            Consignment.status == ConsignmentStatus.PICKED_UP,
        )
    )
    in_transit_ids: list[int] = []
    for c in cons_res.scalars().all():
        c.status = ConsignmentStatus.IN_TRANSIT
        in_transit_ids.append(c.id)

    await db.commit()

    for cid in in_transit_ids:
        await realtime_hub.broadcast_status_change(
            trip_id=trip.id,
            consignment_id=cid,
            new_status=ConsignmentStatus.IN_TRANSIT.value,
        )

    await realtime_hub.broadcast_location_update(
        trip_id=trip.id,
        lat=lat,
        lon=lon,
        speed_kmh=speed_kmh,
        eta_minutes=eta_minutes,
        timestamp=ts,
    )
