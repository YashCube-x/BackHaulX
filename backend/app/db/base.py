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
