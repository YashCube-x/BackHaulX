"""Pydantic schemas for driver return trip matching, acceptance, decline, and GPS updates."""

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.db.base import CargoCategory
from app.schemas.consignment import DriverConsignmentItem


class TripMatchRequest(BaseModel):
    """Broadcast empty return trip & request PDPTW bundle (API_CONTRACTS.md 3C)."""

    origin_name: str = Field(..., min_length=2, max_length=200)
    origin_lat: float = Field(..., ge=-90.0, le=90.0)
    origin_lon: float = Field(..., ge=-180.0, le=180.0)
    dest_name: str = Field(..., min_length=2, max_length=200)
    dest_lat: float = Field(..., ge=-90.0, le=90.0)
    dest_lon: float = Field(..., ge=-180.0, le=180.0)
    vehicle_capacity_kg: int = Field(..., gt=0, le=100000)
    vehicle_capacity_cbm: float | None = Field(default=None, gt=0, le=200.0)
    allowed_cargo_categories: list[CargoCategory] | None = None
    enforce_curfew_windows: bool = Field(default=False)
    deadline_minutes: int = Field(..., gt=0, le=4320)
    buffer_meters: int = Field(default=15000, ge=1000, le=50000)


class TripEconomics(BaseModel):
    """Driver bundle profit breakdown."""

    gross_billing: float
    detour_cost: float
    net_profit: float
    advance_60_pct: float


class TripMatchResponse(BaseModel):
    """Matched bundle response (API_CONTRACTS.md 3C)."""

    trip_id: int
    job_status: str
    matched_consignments: list[DriverConsignmentItem]
    route_steps: list[dict[str, Any]]
    economics: TripEconomics


class TripAcceptRequest(BaseModel):
    """Optional partial consignment selection on accept (API_CONTRACTS.md 3C)."""

    consignment_ids: list[int] | None = None


class TripAcceptResponse(BaseModel):
    """Atomic trip accept response (API_CONTRACTS.md 3C)."""

    trip_id: int
    status: Literal["ASSIGNED"]
    advance_amount: float
    google_maps_url: str


class ActiveTripResponse(BaseModel):
    """Driver's currently active trip and assigned loads (API_CONTRACTS.md 3C)."""

    trip_id: int
    status: str
    origin_name: str
    dest_name: str
    advance_amount: float
    google_maps_url: str
    consignments: list[DriverConsignmentItem]


class TripDeclineResponse(BaseModel):
    """Trip decline response (API_CONTRACTS.md 3C)."""

    trip_id: int
    status: Literal["DECLINED"]


class TripLocationRequest(BaseModel):
    """Driver live GPS stream payload (API_CONTRACTS.md 3C)."""

    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    speed_kmh: float = Field(..., ge=0.0, le=200.0)
    heading: float = Field(..., ge=0.0, le=360.0)


class TripLocationResponse(BaseModel):
    """GPS ingestion ack."""

    ok: bool = True
