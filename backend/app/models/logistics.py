"""Logistics ORM models: ReturnTrip, Consignment, TripAssignment, PodRecord, EscrowLedger, HubScan, DisputeClaim, DriverRating, AuditLog."""

from datetime import datetime, timezone
import secrets

from sqlalchemy import DateTime, Enum, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import (
    Base,
    CargoCategory,
    ConsignmentStatus,
    DisputeReason,
    DisputeStatus,
    EscrowEventType,
    SettlementStatus,
    TripStatus,
)
from app.db.types import geo_column


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


_TRACKING_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"


def generate_tracking_code() -> str:
    """Generate an opaque, non-enumerable consignment tracking code (e.g. BHX-7K9P2M4X)."""
    suffix = "".join(secrets.choice(_TRACKING_ALPHABET) for _ in range(8))
    return f"BHX-{suffix}"


class ReturnTrip(Base):
    """Driver's empty return-trip corridor broadcast and matched bundle."""

    __tablename__ = "return_trips"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    driver_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    origin_name: Mapped[str] = mapped_column(String(200), nullable=False)
    origin_lat: Mapped[float] = mapped_column(Float, nullable=False)
    origin_lon: Mapped[float] = mapped_column(Float, nullable=False)
    dest_name: Mapped[str] = mapped_column(String(200), nullable=False)
    dest_lat: Mapped[float] = mapped_column(Float, nullable=False)
    dest_lon: Mapped[float] = mapped_column(Float, nullable=False)
    vehicle_capacity_kg: Mapped[int] = mapped_column(Integer, nullable=False)
    vehicle_capacity_cbm: Mapped[float] = mapped_column(Float, default=36.0, nullable=False)
    deadline_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    buffer_meters: Mapped[int] = mapped_column(Integer, default=15000, nullable=False)
    status: Mapped[TripStatus] = mapped_column(
        Enum(TripStatus, name="trip_status_enum", native_enum=False),
        default=TripStatus.MATCHED,
        nullable=False,
        index=True,
    )
    route_polyline: Mapped[str | None] = mapped_column(Text, nullable=True)
    route_geom: Mapped[str | None] = mapped_column(
        geo_column("LINESTRING", srid=4326), nullable=True
    )
    baseline_distance_km: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    baseline_duration_min: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    gross_billing_inr: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    detour_km: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    detour_cost_inr: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    net_profit_inr: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    advance_60_pct_inr: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    route_steps_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    matched_consignment_ids_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)

    last_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    last_lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    last_speed_kmh: Mapped[float | None] = mapped_column(Float, nullable=True)
    last_heading: Mapped[float | None] = mapped_column(Float, nullable=True)
    last_location_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    eta_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )

    assignments: Mapped[list["TripAssignment"]] = relationship(
        back_populates="trip", cascade="all, delete-orphan"
    )


class Consignment(Base):
    """Shipper/customer LTL consignment with OTPs, volumetric dimensions, and PostGIS coords."""

    __tablename__ = "consignments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tracking_code: Mapped[str] = mapped_column(
        String(20),
        unique=True,
        nullable=False,
        index=True,
        default=generate_tracking_code,
    )
    shipper_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    weight_kg: Mapped[int] = mapped_column(Integer, nullable=False)
    length_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    width_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    height_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    volume_cbm: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    cargo_category: Mapped[CargoCategory] = mapped_column(
        Enum(CargoCategory, name="cargo_category_enum", native_enum=False),
        default=CargoCategory.GENERAL,
        nullable=False,
    )
    pickup_name: Mapped[str] = mapped_column(String(200), nullable=False)
    pickup_lat: Mapped[float] = mapped_column(Float, nullable=False)
    pickup_lon: Mapped[float] = mapped_column(Float, nullable=False)
    dropoff_name: Mapped[str] = mapped_column(String(200), nullable=False)
    dropoff_lat: Mapped[float] = mapped_column(Float, nullable=False)
    dropoff_lon: Mapped[float] = mapped_column(Float, nullable=False)
    pickup_geom: Mapped[str | None] = mapped_column(
        geo_column("POINT", srid=4326), nullable=True
    )
    dropoff_geom: Mapped[str | None] = mapped_column(
        geo_column("POINT", srid=4326), nullable=True
    )
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    window_end: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    market_rate_inr: Mapped[float] = mapped_column(Float, nullable=False)
    offered_rate: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[ConsignmentStatus] = mapped_column(
        Enum(ConsignmentStatus, name="consignment_status_enum", native_enum=False),
        default=ConsignmentStatus.CREATED,
        nullable=False,
        index=True,
    )
    pickup_otp: Mapped[str] = mapped_column(String(8), nullable=False)
    delivery_otp: Mapped[str] = mapped_column(String(8), nullable=False)
    otp_failed_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    geofence_override_code: Mapped[str | None] = mapped_column(String(16), nullable=True)
    assigned_trip_id: Mapped[int | None] = mapped_column(
        ForeignKey("return_trips.id", ondelete="SET NULL"), nullable=True, index=True
    )
    settlement_status: Mapped[SettlementStatus] = mapped_column(
        Enum(SettlementStatus, name="settlement_status_enum", native_enum=False),
        default=SettlementStatus.PENDING,
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )

    assignment: Mapped["TripAssignment | None"] = relationship(
        back_populates="consignment", uselist=False, cascade="all, delete-orphan"
    )
    pod_record: Mapped["PodRecord | None"] = relationship(
        back_populates="consignment", uselist=False, cascade="all, delete-orphan"
    )


class TripAssignment(Base):
    """Atomic assignment locking a consignment to a return trip."""

    __tablename__ = "trip_assignments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[int] = mapped_column(
        ForeignKey("return_trips.id", ondelete="CASCADE"), nullable=False, index=True
    )
    consignment_id: Mapped[int] = mapped_column(
        ForeignKey("consignments.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    sequence_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    pickup_seq: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    dropoff_seq: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    detour_km: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    allocated_revenue_inr: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    accepted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )

    trip: Mapped[ReturnTrip] = relationship(back_populates="assignments")
    consignment: Mapped[Consignment] = relationship(back_populates="assignment")


class PodRecord(Base):
    """Proof of Pickup and Proof of Delivery telemetry + e-PoD photo URL."""

    __tablename__ = "pod_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    consignment_id: Mapped[int] = mapped_column(
        ForeignKey("consignments.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    trip_id: Mapped[int] = mapped_column(
        ForeignKey("return_trips.id", ondelete="CASCADE"), nullable=False, index=True
    )
    driver_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    pickup_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    pickup_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    pickup_lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    delivery_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    delivery_lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    pod_photo_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )

    consignment: Mapped[Consignment] = relationship(back_populates="pod_record")


class EscrowLedgerEntry(Base):
    """Escrow & settlement ledger for Module 11."""

    __tablename__ = "escrow_ledger"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    consignment_id: Mapped[int | None] = mapped_column(
        ForeignKey("consignments.id", ondelete="SET NULL"), nullable=True, index=True
    )
    trip_id: Mapped[int | None] = mapped_column(
        ForeignKey("return_trips.id", ondelete="SET NULL"), nullable=True, index=True
    )
    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    event_type: Mapped[EscrowEventType] = mapped_column(
        Enum(EscrowEventType, name="escrow_event_enum", native_enum=False),
        nullable=False,
    )
    amount_inr: Mapped[float] = mapped_column(Float, nullable=False)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), unique=True, nullable=True)
    gateway_ref: Mapped[str | None] = mapped_column(String(128), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="COMPLETED", nullable=False)
    metadata_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )


class HubScan(Base):
    """Micro-hub parcel scan-in / scan-out events (Module 12)."""

    __tablename__ = "hub_scans"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    consignment_id: Mapped[int] = mapped_column(
        ForeignKey("consignments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    hub_staff_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    hub_name: Mapped[str] = mapped_column(String(120), nullable=False)
    scan_type: Mapped[str] = mapped_column(String(16), nullable=False)
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )


class DisputeClaim(Base):
    """Shipper/customer dispute or damage claim holding escrow settlement."""

    __tablename__ = "dispute_claims"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    consignment_id: Mapped[int] = mapped_column(
        ForeignKey("consignments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    trip_id: Mapped[int | None] = mapped_column(
        ForeignKey("return_trips.id", ondelete="SET NULL"), nullable=True, index=True
    )
    raised_by_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    reason: Mapped[DisputeReason] = mapped_column(
        Enum(DisputeReason, name="dispute_reason_enum", native_enum=False),
        nullable=False,
    )
    description: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    status: Mapped[DisputeStatus] = mapped_column(
        Enum(DisputeStatus, name="dispute_status_enum", native_enum=False),
        default=DisputeStatus.OPEN,
        nullable=False,
        index=True,
    )
    resolution_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolved_by_admin_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class DriverRating(Base):
    """Post-delivery shipper rating updating DriverProfile.reliability_score."""

    __tablename__ = "driver_ratings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    consignment_id: Mapped[int] = mapped_column(
        ForeignKey("consignments.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    trip_id: Mapped[int | None] = mapped_column(
        ForeignKey("return_trips.id", ondelete="SET NULL"), nullable=True, index=True
    )
    driver_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    rater_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    score: Mapped[int] = mapped_column(Integer, nullable=False)
    comment: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False
    )


class AuditLog(Base):
    """Append-only immutable audit trail for admin overrides, KYC, and dispute actions."""

    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    actor_role: Mapped[str] = mapped_column(String(32), nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    target_type: Mapped[str] = mapped_column(String(64), nullable=False)
    target_id: Mapped[str] = mapped_column(String(64), nullable=False)
    details_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False, index=True
    )


class NotificationLog(Base):
    """Outbound WhatsApp/SMS notification delivery, retry, and consent audit trail."""

    __tablename__ = "notification_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    consignment_id: Mapped[int | None] = mapped_column(
        ForeignKey("consignments.id", ondelete="SET NULL"), nullable=True, index=True
    )
    recipient: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    channel: Mapped[str] = mapped_column(String(16), nullable=False)
    template: Mapped[str] = mapped_column(String(64), nullable=False)
    payload_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    provider: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, nullable=False, index=True
    )
