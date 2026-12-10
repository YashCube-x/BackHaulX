"""ORM model exports so Alembic metadata discovers all tables."""

from app.models.logistics import (
    AuditLog,
    Consignment,
    DisputeClaim,
    DriverRating,
    EscrowLedgerEntry,
    HubScan,
    NotificationLog,
    PodRecord,
    ReturnTrip,
    TripAssignment,
)
from app.models.user import DriverProfile, User

__all__ = [
    "AuditLog",
    "Consignment",
    "DisputeClaim",
    "DriverProfile",
    "DriverRating",
    "EscrowLedgerEntry",
    "HubScan",
    "NotificationLog",
    "PodRecord",
    "ReturnTrip",
    "TripAssignment",
    "User",
]
