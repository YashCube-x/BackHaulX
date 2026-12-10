"""Module 2 tests: Google polyline encoding, OSRM fallback/mock, PostGIS ST_Buffer SQL & corridor pruning."""

from datetime import datetime, timedelta, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import ConsignmentStatus, SettlementStatus, UserRole
from app.db.types import point_ewkt
from app.models.logistics import Consignment
from app.models.user import User
from app.services.geo import (
    build_postgis_corridor_sql,
    decode_polyline,
    encode_polyline,
    fetch_osrm_route,
    prune_corridor_consignments,
)


def test_google_polyline_precision_5_roundtrip() -> None:
    pts = [(27.1767, 78.0081), (27.1591, 78.3957), (26.4499, 80.3319)]
    encoded = encode_polyline(pts)
    assert isinstance(encoded, str) and len(encoded) > 5
    decoded = decode_polyline(encoded)
    assert len(decoded) == len(pts)
    for (lat1, lon1), (lat2, lon2) in zip(pts, decoded):
        assert abs(lat1 - lat2) < 1e-4
        assert abs(lon1 - lon2) < 1e-4


def test_postgis_corridor_sql_uses_st_buffer_and_st_contains() -> None:
    sql = build_postgis_corridor_sql()
    assert "ST_Buffer" in sql
    assert "ST_Contains" in sql
    assert "::geography" in sql
    assert ":buffer_meters" in sql


async def test_corridor_pruning_includes_inside_15km_and_excludes_outside(
    db_session: AsyncSession,
) -> None:
    seller = User(
        name="Seller",
        phone="+91 98111 00001",
        phone_normalized="+919811100001",
        email="geo-seller@backhaulx.in",
        password_hash="hash",
        role=UserRole.SELLER,
    )
    db_session.add(seller)
    await db_session.flush()

    now = datetime.now(timezone.utc)
    # NH-19 Agra -> Kanpur straight/interpolated corridor
    route = await fetch_osrm_route(
        [(27.1767, 78.0081), (26.4499, 80.3319)],
        allow_network=False,
    )

    # Inside 15 km: Firozabad (27.1591, 78.3957) -> Etawah (26.7855, 79.0215)
    inside = Consignment(
        shipper_id=seller.id,
        title="Inside Corridor Load",
        weight_kg=1000,
        pickup_name="Firozabad",
        pickup_lat=27.1591,
        pickup_lon=78.3957,
        dropoff_name="Etawah",
        dropoff_lat=26.7855,
        dropoff_lon=79.0215,
        pickup_geom=point_ewkt(78.3957, 27.1591),
        dropoff_geom=point_ewkt(79.0215, 26.7855),
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=3000.0,
        offered_rate=1500.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="1111",
        delivery_otp="2222",
        settlement_status=SettlementStatus.PENDING,
    )
    # Pickup outside 15 km: Aligarh (27.8974, 78.0880) ~80 km north of Agra-Kanpur corridor
    pickup_outside = Consignment(
        shipper_id=seller.id,
        title="Pickup Outside Corridor",
        weight_kg=900,
        pickup_name="Aligarh",
        pickup_lat=27.8974,
        pickup_lon=78.0880,
        dropoff_name="Etawah",
        dropoff_lat=26.7855,
        dropoff_lon=79.0215,
        pickup_geom=point_ewkt(78.0880, 27.8974),
        dropoff_geom=point_ewkt(79.0215, 26.7855),
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=3500.0,
        offered_rate=1800.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="3333",
        delivery_otp="4444",
        settlement_status=SettlementStatus.PENDING,
    )
    # Dropoff outside 15 km: Lucknow (26.8467, 80.9462) >60 km northeast of Kanpur
    dropoff_outside = Consignment(
        shipper_id=seller.id,
        title="Dropoff Outside Corridor",
        weight_kg=900,
        pickup_name="Firozabad",
        pickup_lat=27.1591,
        pickup_lon=78.3957,
        dropoff_name="Lucknow",
        dropoff_lat=26.8467,
        dropoff_lon=80.9462,
        pickup_geom=point_ewkt(78.3957, 27.1591),
        dropoff_geom=point_ewkt(80.9462, 26.8467),
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=4200.0,
        offered_rate=2100.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="5555",
        delivery_otp="6666",
        settlement_status=SettlementStatus.PENDING,
    )
    # Overweight inside corridor
    overweight = Consignment(
        shipper_id=seller.id,
        title="Overweight Load",
        weight_kg=25000,
        pickup_name="Firozabad",
        pickup_lat=27.1591,
        pickup_lon=78.3957,
        dropoff_name="Etawah",
        dropoff_lat=26.7855,
        dropoff_lon=79.0215,
        pickup_geom=point_ewkt(78.3957, 27.1591),
        dropoff_geom=point_ewkt(79.0215, 26.7855),
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=9000.0,
        offered_rate=4500.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="7777",
        delivery_otp="8888",
        settlement_status=SettlementStatus.PENDING,
    )
    # Reverse-direction inside corridor: Etawah -> Firozabad on an Agra -> Kanpur trip
    reverse_direction = Consignment(
        shipper_id=seller.id,
        title="Reverse Direction Load",
        weight_kg=900,
        pickup_name="Etawah",
        pickup_lat=26.7855,
        pickup_lon=79.0215,
        dropoff_name="Firozabad",
        dropoff_lat=27.1591,
        dropoff_lon=78.3957,
        pickup_geom=point_ewkt(79.0215, 26.7855),
        dropoff_geom=point_ewkt(78.3957, 27.1591),
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=3000.0,
        offered_rate=1500.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="9999",
        delivery_otp="0000",
        settlement_status=SettlementStatus.PENDING,
    )
    # Expired load inside corridor should not match
    expired = Consignment(
        shipper_id=seller.id,
        title="Expired Load",
        weight_kg=900,
        pickup_name="Firozabad",
        pickup_lat=27.1591,
        pickup_lon=78.3957,
        dropoff_name="Etawah",
        dropoff_lat=26.7855,
        dropoff_lon=79.0215,
        pickup_geom=point_ewkt(78.3957, 27.1591),
        dropoff_geom=point_ewkt(79.0215, 26.7855),
        window_start=now - timedelta(hours=10),
        window_end=now - timedelta(hours=1),
        market_rate_inr=3000.0,
        offered_rate=1500.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="1212",
        delivery_otp="3434",
        settlement_status=SettlementStatus.PENDING,
    )
    db_session.add_all(
        [inside, pickup_outside, dropoff_outside, overweight, reverse_direction, expired]
    )
    await db_session.commit()

    matched = await prune_corridor_consignments(
        db_session,
        route_points=route.points,
        buffer_meters=15000,
        vehicle_capacity_kg=7000,
    )
    matched_titles = [c.title for c in matched]
    assert matched_titles == ["Inside Corridor Load"]
