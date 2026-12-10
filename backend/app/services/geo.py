"""Geospatial utilities: OSRM routing, Google precision-5 polyline, PostGIS ST_Buffer/ST_Contains pruning."""

import asyncio
from collections import OrderedDict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import json
import math
import time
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
_OSRM_CACHE_MAX = 128
_OSRM_CACHE_TTL_SEC = 3600


@dataclass(frozen=True)
class RouteGeometry:
    """Highway route geometry and baseline distance/duration."""

    points: list[tuple[float, float]]
    polyline: str
    distance_km: float
    duration_min: float
    source: str


_osrm_memory_cache: OrderedDict[str, tuple[float, RouteGeometry]] = OrderedDict()
_osrm_table_cache: OrderedDict[
    str, tuple[float, tuple[list[list[int]], list[list[int]]]]
] = OrderedDict()
_osrm_http_client: httpx.AsyncClient | None = None
_osrm_http_client_loop: asyncio.AbstractEventLoop | None = None

_IST_OFFSET = timedelta(hours=5, minutes=30)


@dataclass(frozen=True)
class CityNoEntryZone:
    """Heavy commercial vehicle daytime city no-entry zone in IST."""

    city: str
    lat: float
    lon: float
    radius_km: float
    curfew_start_hour_ist: int = 7
    curfew_end_hour_ist: int = 22


CITY_NO_ENTRY_ZONES: tuple[CityNoEntryZone, ...] = (
    CityNoEntryZone("Delhi NCR", 28.6139, 77.2090, 18.0, 7, 22),
    CityNoEntryZone("Agra", 27.1767, 78.0081, 8.0, 7, 22),
    CityNoEntryZone("Kanpur", 26.4499, 80.3319, 9.0, 7, 22),
    CityNoEntryZone("Jaipur", 26.9124, 75.7873, 10.0, 7, 22),
    CityNoEntryZone("Pune", 18.5204, 73.8567, 12.0, 7, 22),
    CityNoEntryZone("Nashik", 19.9975, 73.7898, 8.0, 7, 22),
    CityNoEntryZone("Mumbai", 19.0760, 72.8777, 16.0, 7, 22),
)


def find_no_entry_zone(lat: float, lon: float) -> CityNoEntryZone | None:
    """Return the matching heavy-truck city no-entry zone if (lat, lon) falls inside one."""
    for zone in CITY_NO_ENTRY_ZONES:
        if haversine_km(lat, lon, zone.lat, zone.lon) <= zone.radius_km:
            return zone
    return None


def compute_curfew_intervals_minutes(
    zone: CityNoEntryZone,
    departure_utc: datetime,
    horizon_minutes: int,
) -> list[tuple[int, int]]:
    """Return [start_offset_min, end_offset_min] curfew intervals overlapping [0, horizon_minutes]."""
    dep = (
        departure_utc.replace(tzinfo=timezone.utc)
        if departure_utc.tzinfo is None
        else departure_utc.astimezone(timezone.utc)
    )
    dep_ist = dep + _IST_OFFSET
    day_base = dep_ist.replace(hour=0, minute=0, second=0, microsecond=0)
    intervals: list[tuple[int, int]] = []
    for day_delta in (0, 1, 2):
        day_start = day_base + timedelta(days=day_delta)
        c_start = day_start + timedelta(hours=zone.curfew_start_hour_ist)
        c_end = day_start + timedelta(hours=zone.curfew_end_hour_ist)
        start_m = int(round((c_start - dep_ist).total_seconds() / 60.0))
        end_m = int(round((c_end - dep_ist).total_seconds() / 60.0))
        clamped_start = max(0, start_m)
        clamped_end = min(horizon_minutes, end_m)
        if clamped_end > clamped_start:
            intervals.append((clamped_start, clamped_end))
    return intervals


def _get_osrm_client(timeout_seconds: float) -> httpx.AsyncClient:
    global _osrm_http_client, _osrm_http_client_loop
    running_loop = asyncio.get_running_loop()
    if (
        _osrm_http_client is None
        or _osrm_http_client.is_closed
        or _osrm_http_client_loop is not running_loop
    ):
        _osrm_http_client = httpx.AsyncClient(timeout=timeout_seconds)
        _osrm_http_client_loop = running_loop
    return _osrm_http_client


async def close_osrm_http_client() -> None:
    """Close shared OSRM HTTP client cleanly on app shutdown."""
    global _osrm_http_client, _osrm_http_client_loop
    client = _osrm_http_client
    client_loop = _osrm_http_client_loop
    _osrm_http_client = None
    _osrm_http_client_loop = None
    if client is not None and not client.is_closed:
        try:
            running_loop = asyncio.get_running_loop()
            if client_loop is None or (client_loop is running_loop and not client_loop.is_closed()):
                await client.aclose()
        except RuntimeError:
            pass


def _osrm_cache_key(waypoints: Sequence[tuple[float, float]]) -> str:
    return ";".join(f"{lat:.4f},{lon:.4f}" for lat, lon in waypoints)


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


def _project_onto_segment(
    lat: float,
    lon: float,
    a_lat: float,
    a_lon: float,
    b_lat: float,
    b_lon: float,
) -> tuple[float, float]:
    """Return (distance_m, fraction_t in [0, 1]) from point to segment AB."""
    ref_lat = (lat + a_lat + b_lat) / 3.0
    px, py = _to_xy_m(lat, lon, ref_lat)
    ax, ay = _to_xy_m(a_lat, a_lon, ref_lat)
    bx, by = _to_xy_m(b_lat, b_lon, ref_lat)
    dx = bx - ax
    dy = by - ay
    seg_len_sq = dx * dx + dy * dy
    if seg_len_sq <= 1e-9:
        return math.hypot(px - ax, py - ay), 0.0
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / seg_len_sq))
    proj_x = ax + t * dx
    proj_y = ay + t * dy
    return math.hypot(px - proj_x, py - proj_y), t


def point_to_segment_distance_m(
    lat: float,
    lon: float,
    a_lat: float,
    a_lon: float,
    b_lat: float,
    b_lon: float,
) -> float:
    """Approximate metric distance from point to segment AB in meters."""
    dist, _ = _project_onto_segment(lat, lon, a_lat, a_lon, b_lat, b_lon)
    return dist


def project_onto_route(
    lat: float,
    lon: float,
    polyline: Sequence[tuple[float, float]],
) -> tuple[float, float]:
    """Return (min_distance_m, cumulative_progress_m) along an ordered route polyline."""
    if not polyline:
        return float("inf"), 0.0
    if len(polyline) == 1:
        return haversine_m(lat, lon, polyline[0][0], polyline[0][1]), 0.0

    best_dist = float("inf")
    best_prog = 0.0
    cum_m = 0.0
    for i in range(len(polyline) - 1):
        a_lat, a_lon = polyline[i]
        b_lat, b_lon = polyline[i + 1]
        seg_len = haversine_m(a_lat, a_lon, b_lat, b_lon)
        dist, t = _project_onto_segment(lat, lon, a_lat, a_lon, b_lat, b_lon)
        if dist < best_dist:
            best_dist = dist
            best_prog = cum_m + t * seg_len
        cum_m += seg_len
    return best_dist, best_prog


def is_forward_along_route(
    pickup_lat: float,
    pickup_lon: float,
    dropoff_lat: float,
    dropoff_lon: float,
    route_points: Sequence[tuple[float, float]],
) -> bool:
    """Return True only when pickup precedes dropoff along the driver's ordered route."""
    if len(route_points) < 2:
        return True
    _, pickup_prog = project_onto_route(pickup_lat, pickup_lon, route_points)
    _, dropoff_prog = project_onto_route(dropoff_lat, dropoff_lon, route_points)
    return dropoff_prog > pickup_prog


def point_to_polyline_distance_m(
    lat: float,
    lon: float,
    polyline: Sequence[tuple[float, float]],
) -> float:
    """Minimum metric distance in meters from point to a multi-segment polyline."""
    dist, _ = project_onto_route(lat, lon, polyline)
    return dist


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
        import time

        cache_key = _osrm_cache_key(waypoints)
        now_ts = time.monotonic()
        cached = _osrm_memory_cache.get(cache_key)
        if cached is not None and (now_ts - cached[0]) < _OSRM_CACHE_TTL_SEC:
            _osrm_memory_cache.move_to_end(cache_key)
            return cached[1]

        from app.services.realtime import realtime_hub

        redis_client = await realtime_hub.get_redis()
        if redis_client is not None:
            try:
                raw_cached = await redis_client.get(f"backhaulx:osrm:{cache_key}")
                if raw_cached:
                    data = json.loads(raw_cached)
                    decoded = decode_polyline(data["polyline"])
                    if len(decoded) >= 2:
                        geom = RouteGeometry(
                            points=decoded,
                            polyline=data["polyline"],
                            distance_km=float(data["distance_km"]),
                            duration_min=float(data["duration_min"]),
                            source="osrm",
                        )
                        _osrm_memory_cache[cache_key] = (now_ts, geom)
                        return geom
            except Exception:
                pass

        coords = ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in waypoints)
        url = (
            f"{settings.osrm_base_url.rstrip('/')}/route/v1/driving/{coords}"
            "?overview=full&geometries=polyline"
        )
        try:
            client = _get_osrm_client(settings.osrm_timeout_seconds)
            resp = await client.get(url)
            if resp.status_code == 200:
                payload = resp.json()
                routes = payload.get("routes") or []
                if routes:
                    route = routes[0]
                    encoded = route.get("geometry") or ""
                    decoded = decode_polyline(encoded)
                    if len(decoded) >= 2:
                        geom = RouteGeometry(
                            points=decoded,
                            polyline=encoded,
                            distance_km=round(float(route.get("distance", 0.0)) / 1000.0, 2),
                            duration_min=round(float(route.get("duration", 0.0)) / 60.0, 1),
                            source="osrm",
                        )
                        _osrm_memory_cache[cache_key] = (now_ts, geom)
                        while len(_osrm_memory_cache) > _OSRM_CACHE_MAX:
                            _osrm_memory_cache.popitem(last=False)
                        if redis_client is not None:
                            try:
                                await redis_client.setex(
                                    f"backhaulx:osrm:{cache_key}",
                                    _OSRM_CACHE_TTL_SEC,
                                    json.dumps(
                                        {
                                            "polyline": geom.polyline,
                                            "distance_km": geom.distance_km,
                                            "duration_min": geom.duration_min,
                                        }
                                    ),
                                )
                            except Exception:
                                pass
                        return geom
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


def _clone_matrix(mat: list[list[int]]) -> list[list[int]]:
    return [row[:] for row in mat]


async def fetch_osrm_table(
    waypoints: Sequence[tuple[float, float]],
    *,
    allow_network: bool = True,
) -> tuple[list[list[int]], list[list[int]]] | None:
    """Fetch NxN driving distance (m) & duration (min) matrices via OSRM /table API."""
    n = len(waypoints)
    if n < 2:
        return None

    settings = get_settings()
    if not allow_network or not settings.osrm_base_url:
        return None

    cache_key = _osrm_cache_key(waypoints)
    now_ts = time.monotonic()
    cached = _osrm_table_cache.get(cache_key)
    if cached is not None and (now_ts - cached[0]) < _OSRM_CACHE_TTL_SEC:
        _osrm_table_cache.move_to_end(cache_key)
        return _clone_matrix(cached[1][0]), _clone_matrix(cached[1][1])

    from app.services.realtime import realtime_hub

    redis_client = await realtime_hub.get_redis()
    if redis_client is not None:
        try:
            raw_cached = await redis_client.get(f"backhaulx:osrm_table:{cache_key}")
            if raw_cached:
                data = json.loads(raw_cached)
                dists = data.get("distances_m")
                durs = data.get("durations_min")
                if (
                    isinstance(dists, list)
                    and isinstance(durs, list)
                    and len(dists) == n
                    and len(durs) == n
                ):
                    _osrm_table_cache[cache_key] = (now_ts, (dists, durs))
                    return _clone_matrix(dists), _clone_matrix(durs)
        except Exception:
            pass

    coords = ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in waypoints)
    url = (
        f"{settings.osrm_base_url.rstrip('/')}/table/v1/driving/{coords}"
        "?annotations=distance,duration"
    )
    try:
        client = _get_osrm_client(settings.osrm_timeout_seconds)
        resp = await client.get(url)
        if resp.status_code != 200:
            return None
        payload = resp.json()
        raw_dists = payload.get("distances")
        raw_durs = payload.get("durations")
        if (
            not isinstance(raw_dists, list)
            or not isinstance(raw_durs, list)
            or len(raw_dists) != n
            or len(raw_durs) != n
        ):
            return None

        dists_m: list[list[int]] = []
        durs_min: list[list[int]] = []
        for i in range(n):
            if (
                not isinstance(raw_dists[i], list)
                or not isinstance(raw_durs[i], list)
                or len(raw_dists[i]) != n
                or len(raw_durs[i]) != n
            ):
                return None
            dist_row: list[int] = []
            dur_row: list[int] = []
            for j in range(n):
                d_val = raw_dists[i][j]
                t_val = raw_durs[i][j]
                if d_val is None or t_val is None:
                    return None
                dist_row.append(max(0, int(round(float(d_val)))))
                dur_row.append(max(0, int(round(float(t_val) / 60.0))))
            dists_m.append(dist_row)
            durs_min.append(dur_row)

        _osrm_table_cache[cache_key] = (now_ts, (dists_m, durs_min))
        while len(_osrm_table_cache) > _OSRM_CACHE_MAX:
            _osrm_table_cache.popitem(last=False)
        if redis_client is not None:
            try:
                await redis_client.setex(
                    f"backhaulx:osrm_table:{cache_key}",
                    _OSRM_CACHE_TTL_SEC,
                    json.dumps({"distances_m": dists_m, "durations_min": durs_min}),
                )
            except Exception:
                pass
        return _clone_matrix(dists_m), _clone_matrix(durs_min)
    except Exception:
        return None


def build_postgis_corridor_sql() -> str:
    """PostGIS ST_Buffer + ST_Contains corridor pruning query used on PostgreSQL."""
    return """
        SELECT id
        FROM consignments
        WHERE status IN ('CREATED', 'CORRIDOR_MATCHED')
          AND assigned_trip_id IS NULL
          AND weight_kg <= :vehicle_capacity_kg
          AND volume_cbm <= :vehicle_capacity_cbm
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


def downsample_route(
    points: Sequence[tuple[float, float]],
    max_points: int = 300,
) -> list[tuple[float, float]]:
    """Keep endpoints and evenly sampled vertices so PostGIS/GeoJSON stay fast on long routes."""
    pts = list(points)
    if len(pts) <= max_points:
        return pts
    step = (len(pts) - 1) / (max_points - 1)
    sampled = [pts[int(round(i * step))] for i in range(max_points - 1)]
    sampled.append(pts[-1])
    return sampled


_downsample_route = downsample_route


async def prune_corridor_consignments(
    db: AsyncSession,
    *,
    route_points: Sequence[tuple[float, float]],
    buffer_meters: int,
    vehicle_capacity_kg: int,
    vehicle_capacity_cbm: float = 36.0,
) -> list[Consignment]:
    """Return unassigned, unexpired, forward-direction consignments inside buffer_meters."""
    dialect_name = db.bind.dialect.name if db.bind is not None else "sqlite"
    sampled_points = downsample_route(route_points)

    if dialect_name == "postgresql":
        route_wkt = linestring_wkt(sampled_points)
        rows = await db.execute(
            text(build_postgis_corridor_sql()),
            {
                "route_wkt": route_wkt,
                "buffer_meters": buffer_meters,
                "vehicle_capacity_kg": vehicle_capacity_kg,
                "vehicle_capacity_cbm": vehicle_capacity_cbm,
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
        return [
            item
            for item in res.scalars().all()
            if is_forward_along_route(
                item.pickup_lat,
                item.pickup_lon,
                item.dropoff_lat,
                item.dropoff_lon,
                sampled_points,
            )
        ]

    res = await db.execute(
        select(Consignment)
        .where(
            Consignment.status.in_(
                [ConsignmentStatus.CREATED, ConsignmentStatus.CORRIDOR_MATCHED]
            ),
            Consignment.assigned_trip_id.is_(None),
            Consignment.weight_kg <= vehicle_capacity_kg,
            Consignment.volume_cbm <= vehicle_capacity_cbm,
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
        p_dist, p_prog = project_onto_route(item.pickup_lat, item.pickup_lon, route_points)
        d_dist, d_prog = project_onto_route(item.dropoff_lat, item.dropoff_lon, route_points)
        if p_dist <= buffer_meters and d_dist <= buffer_meters and d_prog > p_prog:
            matched.append(item)
    return matched
