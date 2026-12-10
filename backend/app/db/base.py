"""Database declarative base and shared contract enums."""

from enum import StrEnum

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """SQLAlchemy declarative base for BackHaulX models."""


class UserRole(StrEnum):
    """User roles defined in API_CONTRACTS.md."""

    SELLER = "SELLER"
    CUSTOMER = "CUSTOMER"
    DRIVER = "DRIVER"
    ADMIN = "ADMIN"
    HUB_STAFF = "HUB_STAFF"


class KycStatus(StrEnum):
    """Driver KYC status enum defined in API_CONTRACTS.md."""

    PENDING = "PENDING"
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"


class ConsignmentStatus(StrEnum):
    """Consignment lifecycle enum defined in API_CONTRACTS.md."""

    CREATED = "CREATED"
    CORRIDOR_MATCHED = "CORRIDOR_MATCHED"
    ASSIGNED = "ASSIGNED"
    PICKED_UP = "PICKED_UP"
    IN_TRANSIT = "IN_TRANSIT"
    DELIVERED = "DELIVERED"
    SETTLED = "SETTLED"
    CANCELLED = "CANCELLED"
    EXPIRED = "EXPIRED"


class TripStatus(StrEnum):
    """Return trip lifecycle states."""

    MATCHING = "MATCHING"
    MATCHED = "MATCHED"
    ASSIGNED = "ASSIGNED"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    DECLINED = "DECLINED"
    CANCELLED = "CANCELLED"


class SettlementStatus(StrEnum):
    """Escrow settlement state for a consignment."""

    PENDING = "PENDING"
    ADVANCE_PAID = "ADVANCE_PAID"
    SETTLED = "SETTLED"


class EscrowEventType(StrEnum):
    """Ledger event types for Module 11 Escrow & Payouts."""

    SHIPPER_ESCROW_LOCK = "SHIPPER_ESCROW_LOCK"
    DRIVER_ADVANCE_60 = "DRIVER_ADVANCE_60"
    DRIVER_SETTLEMENT_40 = "DRIVER_SETTLEMENT_40"
    REFUND = "REFUND"
