"""Marginal detour pricing & market vs pooled quote calculation (Module 3)."""

from dataclasses import dataclass

from app.services.geo import ROAD_CIRCUITY_FACTOR, haversine_km

FUEL_COST_PER_KM_INR = 12.5
TOLL_SURCHARGE_PER_DETOUR_KM_INR = 2.5
LOADING_HANDLING_INR_PER_STOP = 120.0
MIN_POOLED_RATE_INR = 450.0


@dataclass(frozen=True)
class QuoteBreakdown:
    """Calculated quote comparing market charter rate vs BackHaulX pooled rate."""

    market_rate_inr: float
    pooled_rate_inr: float
    savings_pct: float
    distance_km: float


def _market_charter_rate_inr(road_km: float, weight_kg: int) -> float:
    """Benchmark dedicated charter rate scaled by Indian LCV/ICV/HCV truck tiers."""
    if weight_kg <= 1000:
        base, per_km, per_kg, floor = 750.0, 22.0, 0.85, 1100.0
    elif weight_kg <= 3500:
        base, per_km, per_kg, floor = 1100.0, 30.0, 1.05, 1400.0
    else:
        base, per_km, per_kg, floor = 1500.0, 40.0, 1.15, 2000.0
    return round(max(floor, base + road_km * per_km + weight_kg * per_kg), 2)


def _pooled_distance_charge_inr(road_km: float) -> float:
    """Distance-tapered pooled linehaul charge (short/medium/long-haul slabs)."""
    slab1 = min(road_km, 250.0) * 10.5
    slab2 = max(0.0, min(road_km, 600.0) - 250.0) * 8.0
    slab3 = max(0.0, road_km - 600.0) * 6.5
    return slab1 + slab2 + slab3


def compute_consignment_quote(
    *,
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    weight_kg: int,
    road_km: float | None = None,
) -> QuoteBreakdown:
    """Compute instant pooled vs market charter rate in INR."""
    if road_km is not None and road_km > 0:
        effective_km = max(5.0, float(road_km))
    else:
        straight_km = haversine_km(origin_lat, origin_lon, dest_lat, dest_lon)
        effective_km = max(5.0, straight_km * ROAD_CIRCUITY_FACTOR)

    market_rate = _market_charter_rate_inr(effective_km, weight_kg)

    pooled_raw = 280.0 + _pooled_distance_charge_inr(effective_km) + weight_kg * 1.05
    pooled_rate = round(
        min(market_rate * 0.72, max(MIN_POOLED_RATE_INR, pooled_raw)),
        2,
    )
    savings_pct = round(((market_rate - pooled_rate) / market_rate) * 100.0, 1)
    return QuoteBreakdown(
        market_rate_inr=market_rate,
        pooled_rate_inr=pooled_rate,
        savings_pct=max(0.0, savings_pct),
        distance_km=round(effective_km, 2),
    )


def compute_detour_cost_inr(detour_km: float, stop_count: int) -> float:
    """Estimate marginal truck detour cost (extra fuel + tolls + loading stops)."""
    extra_km = max(0.0, detour_km)
    cost = (
        extra_km * (FUEL_COST_PER_KM_INR + TOLL_SURCHARGE_PER_DETOUR_KM_INR)
        + max(0, stop_count) * LOADING_HANDLING_INR_PER_STOP
    )
    return round(cost, 2)
