"""Cross-dialect PostGIS Geometry column helper supporting PostgreSQL+PostGIS and SQLite tests."""

from typing import Any

from geoalchemy2 import Geometry
from sqlalchemy import Text


def geo_column(geometry_type: str = "POINT", srid: int = 4326) -> Any:
    """Return PostGIS Geometry(SRID=4326) on PostgreSQL and TEXT WKT on SQLite."""
    return Text().with_variant(
        Geometry(geometry_type=geometry_type, srid=srid, spatial_index=False),
        "postgresql",
    )


def point_ewkt(lon: float, lat: float, srid: int = 4326) -> str:
    """Format lon/lat pair as EWKT POINT string accepted by PostGIS and SQLite."""
    return f"SRID={srid};POINT({lon:.6f} {lat:.6f})"


def linestring_wkt(points: list[tuple[float, float]]) -> str:
    """Format [(lat, lon), ...] sequence as WKT LINESTRING(lon lat, ...)."""
    if len(points) < 2:
        p = points[0] if points else (0.0, 0.0)
        coords = f"{p[1]:.6f} {p[0]:.6f}, {p[1]:.6f} {p[0]:.6f}"
    else:
        coords = ", ".join(f"{lon:.6f} {lat:.6f}" for lat, lon in points)
    return f"LINESTRING({coords})"


def linestring_ewkt(points: list[tuple[float, float]], srid: int = 4326) -> str:
    """Format [(lat, lon), ...] sequence as EWKT LINESTRING."""
    return f"SRID={srid};{linestring_wkt(points)}"
