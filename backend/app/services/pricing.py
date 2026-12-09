"""Marginal detour pricing & market vs pooled quote calculation (Module 3)."""

from dataclasses import dataclass

from app.services.geo import ROAD_CIRCUITY_FACTOR, haversine_km

FUEL_COST_PER_KM_INR = 12.5
TOLL_SURCHARGE_PER_DETOUR_KM_INR = 2.5
LOADING_HANDLING_INR_PER_STOP = 120.0
DEDICATED_MARKET_RATE_PER_KM_INR = 36.0
DEDICATED_MARKET_BASE_INR = 1100.0
MIN_MARKET_RATE_INR = 1400.0
MIN_POOLED_RATE_INR = 450.0


@dataclass(frozen=True)
class QuoteBreakdown:
    """Calculated quote comparing market charter rate vs BackHaulX pooled rate."""

    market_rate_inr: float
    pooled_rate_inr: float
    savings_pct: float
    distance_km: float


def compute_consignment_quote(
    *,
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    weight_kg: int,
) -> QuoteBreakdown:
    """Compute instant pooled vs market charter rate in INR."""
    straight_km = haversine_km(origin_lat, origin_lon, dest_lat, dest_lon)
    road_km = max(5.0, straight_km * ROAD_CIRCUITY_FACTOR)

    market_raw = (
        DEDICATED_MARKET_BASE_INR
        + road_km * DEDICATED_MARKET_RATE_PER_KM_INR
        + weight_kg * 1.15
    )
    market_rate = round(max(MIN_MARKET_RATE_INR, market_raw), 2)

    # Pooled rate prices marginal corridor detour + weight handling, typically 45-65% cheaper.
    pooled_raw = (
        280.0
        + road_km * 8.5
        + weight_kg * 1.05
    )
    pooled_rate = round(
        min(market_rate * 0.72, max(MIN_POOLED_RATE_INR, pooled_raw)),
        2,
    )
    savings_pct = round(((market_rate - pooled_rate) / market_rate) * 100.0, 1)
    return QuoteBreakdown(
        market_rate_inr=market_rate,
        pooled_rate_inr=pooled_rate,
        savings_pct=max(0.0, savings_pct),
        distance_km=round(road_km, 2),
    )


def compute_detour_cost_inr(detour_km: float, stop_count: int) -> float:
    """Estimate marginal truck detour cost (extra fuel + tolls + loading stops)."""
    extra_km = max(0.0, detour_km)
    cost = (
        extra_km * (FUEL_COST_PER_KM_INR + TOLL_SURCHARGE_PER_DETOUR_KM_INR)
        + max(0, stop_count) * LOADING_HANDLING_INR_PER_STOP
    )
    return round(cost, 2)
