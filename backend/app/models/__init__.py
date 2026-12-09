"""ORM model exports so Alembic metadata discovers all tables."""

from app.models.logistics import (
    Consignment,
    EscrowLedgerEntry,
    HubScan,
    PodRecord,
    ReturnTrip,
    TripAssignment,
)
from app.models.user import DriverProfile, User

__all__ = [
    "Consignment",
    "DriverProfile",
    "EscrowLedgerEntry",
    "HubScan",
    "PodRecord",
    "ReturnTrip",
    "TripAssignment",
    "User",
]
