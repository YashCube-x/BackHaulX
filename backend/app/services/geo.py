"""Geospatial utilities: OSRM routing, Google precision-5 polyline, PostGIS ST_Buffer/ST_Contains pruning."""

from dataclasses import dataclass
from datetime import datetime, timezone
import math
from typing import Sequence

import httpx
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.base import ConsignmentStatus
from app.db.types import linestring_wkt
from app.models.logistics import Consignment

EARTH_RADIUS_M = 6_371_000.0
ROAD_CIRCUITY_FACTOR = 1.18
HIGHWAY_AVG_KMH = 52.0


@dataclass(frozen=True)
class RouteGeometry:
    """Highway route geometry and baseline distance/duration."""

    points: list[tuple[float, float]]
    polyline: str
    distance_km: float
    duration_min: float
    source: str


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in meters between two WGS84 coordinates."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_M * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers."""
    return haversine_m(lat1, lon1, lat2, lon2) / 1000.0


def _encode_value(value: int) -> str:
    shifted = ~(value << 1) if value < 0 else (value << 1)
    chunks: list[str] = []
    while shifted >= 0x20:
        chunks.append(chr((0x20 | (shifted & 0x1F)) + 63))
        shifted >>= 5
    chunks.append(chr(shifted + 63))
    return "".join(chunks)


def encode_polyline(points: Sequence[tuple[float, float]]) -> str:
    """Encode (lat, lon) sequence using Google Encoded Polyline Algorithm (precision 5)."""
    result: list[str] = []
    prev_lat = 0
    prev_lon = 0
    for lat, lon in points:
        lat_i = int(round(lat * 1e5))
        lon_i = int(round(lon * 1e5))
        result.append(_encode_value(lat_i - prev_lat))
        result.append(_encode_value(lon_i - prev_lon))
        prev_lat = lat_i
        prev_lon = lon_i
    return "".join(result)


def decode_polyline(encoded: str) -> list[tuple[float, float]]:
    """Decode Google Encoded Polyline (precision 5) into [(lat, lon), ...]."""
    if not encoded:
        return []
    points: list[tuple[float, float]] = []
    idx = 0
    lat = 0
    lon = 0
    length = len(encoded)

    while idx < length:
        for is_lon in (False, True):
            shift = 0
            result = 0
            while idx < length:
                b = ord(encoded[idx]) - 63
                idx += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if (result & 1) else (result >> 1)
            if is_lon:
                lon += delta
            else:
                lat += delta
        points.append((lat / 1e5, lon / 1e5))
    return points


def _to_xy_m(lat: float, lon: float, ref_lat: float) -> tuple[float, float]:
    lat_m = math.radians(lat) * EARTH_RADIUS_M
    lon_m = math.radians(lon) * EARTH_RADIUS_M * math.cos(math.radians(ref_lat))
    return lon_m, lat_m


def point_to_segment_distance_m(
    lat: float,
    lon: float,
    a_lat: float,
    a_lon: float,
    b_lat: float,
    b_lon: float,
) -> float:
    """Approximate metric distance from point to segment AB in meters."""
    ref_lat = (lat + a_lat + b_lat) / 3.0
    px, py = _to_xy_m(lat, lon, ref_lat)
    ax, ay = _to_xy_m(a_lat, a_lon, ref_lat)
    bx, by = _to_xy_m(b_lat, b_lon, ref_lat)
    dx = bx - ax
    dy = by - ay
    seg_len_sq = dx * dx + dy * dy
    if seg_len_sq <= 1e-9:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / seg_len_sq))
    proj_x = ax + t * dx
    proj_y = ay + t * dy
    return math.hypot(px - proj_x, py - proj_y)


def point_to_polyline_distance_m(
    lat: float,
    lon: float,
    polyline: Sequence[tuple[float, float]],
) -> float:
    """Minimum metric distance in meters from point to a multi-segment polyline."""
    if not polyline:
        return float("inf")
    if len(polyline) == 1:
        return haversine_m(lat, lon, polyline[0][0], polyline[0][1])
    return min(
        point_to_segment_distance_m(
            lat,
            lon,
            polyline[i][0],
            polyline[i][1],
            polyline[i + 1][0],
            polyline[i + 1][1],
        )
        for i in range(len(polyline) - 1)
    )


def polyline_distance_km(points: Sequence[tuple[float, float]]) -> float:
    """Total path distance in kilometers across ordered points."""
    if len(points) < 2:
        return 0.0
    total_m = sum(
        haversine_m(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1])
        for i in range(len(points) - 1)
    )
    return total_m / 1000.0


def _interpolate_waypoints(waypoints: Sequence[tuple[float, float]], steps_per_leg: int = 8) -> list[tuple[float, float]]:
    if len(waypoints) < 2:
        return list(waypoints)
    pts: list[tuple[float, float]] = []
    for i in range(len(waypoints) - 1):
        a_lat, a_lon = waypoints[i]
        b_lat, b_lon = waypoints[i + 1]
        for s in range(steps_per_leg):
            t = s / steps_per_leg
            pts.append((a_lat + (b_lat - a_lat) * t, a_lon + (b_lon - a_lon) * t))
    pts.append(waypoints[-1])
    return pts


async def fetch_osrm_route(
    waypoints: Sequence[tuple[float, float]],
    *,
    allow_network: bool = True,
) -> RouteGeometry:
    """Fetch driving geometry from OSRM; fall back cleanly to highway-factored polyline if unavailable."""
    if len(waypoints) < 2:
        raise ValueError("At least two waypoints are required for routing.")

    settings = get_settings()
    if allow_network and settings.osrm_base_url:
        coords = ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in waypoints)
        url = (
            f"{settings.osrm_base_url.rstrip('/')}/route/v1/driving/{coords}"
            "?overview=full&geometries=polyline"
        )
        try:
            async with httpx.AsyncClient(timeout=settings.osrm_timeout_seconds) as client:
                resp = await client.get(url)
            if resp.status_code == 200:
                payload = resp.json()
                routes = payload.get("routes") or []
                if routes:
                    route = routes[0]
                    encoded = route.get("geometry") or ""
                    decoded = decode_polyline(encoded)
                    if len(decoded) >= 2:
                        return RouteGeometry(
                            points=decoded,
                            polyline=encoded,
                            distance_km=round(float(route.get("distance", 0.0)) / 1000.0, 2),
                            duration_min=round(float(route.get("duration", 0.0)) / 60.0, 1),
                            source="osrm",
                        )
        except Exception:
            pass

    points = _interpolate_waypoints(waypoints)
    raw_km = polyline_distance_km(waypoints)
    road_km = round(max(1.0, raw_km * ROAD_CIRCUITY_FACTOR), 2)
    duration_min = round((road_km / HIGHWAY_AVG_KMH) * 60.0, 1)
    return RouteGeometry(
        points=points,
        polyline=encode_polyline(points),
        distance_km=road_km,
        duration_min=duration_min,
        source="fallback",
    )


def build_postgis_corridor_sql() -> str:
    """PostGIS ST_Buffer + ST_Contains corridor pruning query used on PostgreSQL."""
    return """
        SELECT id
        FROM consignments
        WHERE status IN ('CREATED', 'CORRIDOR_MATCHED')
          AND assigned_trip_id IS NULL
          AND weight_kg <= :vehicle_capacity_kg
          AND window_end > NOW()
          AND ST_Contains(
                ST_Buffer(ST_GeomFromText(:route_wkt, 4326)::geography, :buffer_meters)::geometry,
                pickup_geom
              )
          AND ST_Contains(
                ST_Buffer(ST_GeomFromText(:route_wkt, 4326)::geography, :buffer_meters)::geometry,
                dropoff_geom
              )
        ORDER BY created_at ASC
    """.strip()


async def prune_corridor_consignments(
    db: AsyncSession,
    *,
    route_points: Sequence[tuple[float, float]],
    buffer_meters: int,
    vehicle_capacity_kg: int,
) -> list[Consignment]:
    """Return unassigned consignments whose pickup AND dropoff both fall inside buffer_meters of the corridor."""
    dialect_name = db.bind.dialect.name if db.bind is not None else "sqlite"

    if dialect_name == "postgresql":
        route_wkt = linestring_wkt(list(route_points))
        rows = await db.execute(
            text(build_postgis_corridor_sql()),
            {
                "route_wkt": route_wkt,
                "buffer_meters": buffer_meters,
                "vehicle_capacity_kg": vehicle_capacity_kg,
            },
        )
        candidate_ids = [int(r[0]) for r in rows.fetchall()]
        if not candidate_ids:
            return []
        res = await db.execute(
            select(Consignment)
            .where(Consignment.id.in_(candidate_ids))
            .order_by(Consignment.id.asc())
        )
        return list(res.scalars().all())

    res = await db.execute(
        select(Consignment)
        .where(
            Consignment.status.in_(
                [ConsignmentStatus.CREATED, ConsignmentStatus.CORRIDOR_MATCHED]
            ),
            Consignment.assigned_trip_id.is_(None),
            Consignment.weight_kg <= vehicle_capacity_kg,
        )
        .order_by(Consignment.id.asc())
    )
    now = datetime.now(timezone.utc)
    candidates = list(res.scalars().all())
    matched: list[Consignment] = []
    for item in candidates:
        win_end = (
            item.window_end.replace(tzinfo=timezone.utc)
            if item.window_end.tzinfo is None
            else item.window_end
        )
        if win_end <= now:
            continue
        p_dist = point_to_polyline_distance_m(item.pickup_lat, item.pickup_lon, route_points)
        d_dist = point_to_polyline_distance_m(item.dropoff_lat, item.dropoff_lon, route_points)
        if p_dist <= buffer_meters and d_dist <= buffer_meters:
            matched.append(item)
    return matched
