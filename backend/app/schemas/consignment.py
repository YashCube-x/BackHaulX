"""Pydantic schemas for consignments, quotes, tracking, pickup/delivery OTP verification."""

from datetime import datetime

from pydantic import BaseModel, Field, model_validator

from app.db.base import CargoCategory, ConsignmentStatus


class QuoteRequest(BaseModel):
    """Instant pooled vs market quote request (API_CONTRACTS.md 3B)."""

    origin_lat: float = Field(..., ge=-90.0, le=90.0)
    origin_lon: float = Field(..., ge=-180.0, le=180.0)
    dest_lat: float = Field(..., ge=-90.0, le=90.0)
    dest_lon: float = Field(..., ge=-180.0, le=180.0)
    weight_kg: int = Field(..., gt=0, le=50000)


class QuoteResponse(BaseModel):
    """Instant quote response (API_CONTRACTS.md 3B)."""

    market_rate_inr: float
    pooled_rate_inr: float
    savings_pct: float


class CreateConsignmentRequest(BaseModel):
    """Book a new LTL consignment (API_CONTRACTS.md 3B)."""

    title: str = Field(..., min_length=2, max_length=200)
    weight_kg: int = Field(..., gt=0, le=50000)
    pickup_name: str = Field(..., min_length=2, max_length=200)
    pickup_lat: float = Field(..., ge=-90.0, le=90.0)
    pickup_lon: float = Field(..., ge=-180.0, le=180.0)
    dropoff_name: str = Field(..., min_length=2, max_length=200)
    dropoff_lat: float = Field(..., ge=-90.0, le=90.0)
    dropoff_lon: float = Field(..., ge=-180.0, le=180.0)
    window_start: datetime
    window_end: datetime
    length_cm: float | None = Field(default=None, gt=0, le=2000.0)
    width_cm: float | None = Field(default=None, gt=0, le=500.0)
    height_cm: float | None = Field(default=None, gt=0, le=500.0)
    volume_cbm: float | None = Field(default=None, gt=0, le=120.0)
    cargo_category: CargoCategory = Field(default=CargoCategory.GENERAL)

    @model_validator(mode="after")
    def validate_window(self) -> "CreateConsignmentRequest":
        if self.window_end <= self.window_start:
            raise ValueError("window_end must be after window_start")
        if (
            self.volume_cbm is None
            and self.length_cm is not None
            and self.width_cm is not None
            and self.height_cm is not None
        ):
            self.volume_cbm = round(
                (self.length_cm * self.width_cm * self.height_cm) / 1_000_000.0, 3
            )
        return self


class CreateConsignmentResponse(BaseModel):
    """Booking response containing tracking_code and generated pickup & delivery OTPs."""

    id: int
    tracking_code: str
    status: ConsignmentStatus
    pickup_otp: str
    delivery_otp: str


class ConsignmentSummary(BaseModel):
    """Authenticated shipper's consignment item (API_CONTRACTS.md 3B)."""

    id: int
    tracking_code: str
    title: str
    status: ConsignmentStatus
    weight_kg: int
    offered_rate: float
    pickup_otp: str
    delivery_otp: str
    assigned_trip_id: int | None = None
    pickup_name: str
    pickup_lat: float
    pickup_lon: float
    dropoff_name: str
    dropoff_lat: float
    dropoff_lon: float
    volume_cbm: float = 1.0
    cargo_category: CargoCategory = CargoCategory.GENERAL
    length_cm: float | None = None
    width_cm: float | None = None
    height_cm: float | None = None
    pod_photo_url: str | None = None


class DriverConsignmentItem(BaseModel):
    """Consignment summary returned inside driver trip match (excludes shipper OTPs)."""

    id: int
    tracking_code: str
    title: str
    status: ConsignmentStatus
    weight_kg: int
    offered_rate: float
    assigned_trip_id: int | None = None
    pickup_name: str
    pickup_lat: float
    pickup_lon: float
    dropoff_name: str
    dropoff_lat: float
    dropoff_lon: float
    volume_cbm: float = 1.0
    cargo_category: CargoCategory = CargoCategory.GENERAL
    length_cm: float | None = None
    width_cm: float | None = None
    height_cm: float | None = None
    pod_photo_url: str | None = None


class ConsignmentTrackResponse(BaseModel):
    """Public live tracking snapshot (API_CONTRACTS.md 3B)."""

    id: int
    tracking_code: str
    status: ConsignmentStatus
    trip_id: int | None = None
    ws_token: str | None = None
    driver_name: str | None = None
    vehicle_reg: str | None = None
    eta_minutes: int | None = None
    last_lat: float | None = None
    last_lon: float | None = None
    route_polyline: str | None = None


class PickupVerifyRequest(BaseModel):
    """Driver pickup OTP verification request (API_CONTRACTS.md 3C)."""

    otp: str = Field(..., min_length=4, max_length=8)
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    override_code: str | None = Field(default=None, max_length=16)


class PickupVerifyResponse(BaseModel):
    """Driver pickup verification response."""

    status: ConsignmentStatus


class DeliverVerifyRequest(BaseModel):
    """Driver delivery OTP + e-PoD verification request (API_CONTRACTS.md 3C)."""

    otp: str = Field(..., min_length=4, max_length=8)
    pod_photo_url: str = Field(..., min_length=1, max_length=512)
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    override_code: str | None = Field(default=None, max_length=16)


class DeliverVerifyResponse(BaseModel):
    """Driver delivery verification response."""

    status: ConsignmentStatus
    settlement_status: str
