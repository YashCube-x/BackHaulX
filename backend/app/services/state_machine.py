"""Strict consignment state machine transitions (Module 4)."""

from app.core.errors import AppError
from app.db.base import ConsignmentStatus

ALLOWED_TRANSITIONS: dict[ConsignmentStatus, set[ConsignmentStatus]] = {
    ConsignmentStatus.CREATED: {
        ConsignmentStatus.CORRIDOR_MATCHED,
        ConsignmentStatus.ASSIGNED,
        ConsignmentStatus.CANCELLED,
        ConsignmentStatus.EXPIRED,
    },
    ConsignmentStatus.CORRIDOR_MATCHED: {
        ConsignmentStatus.ASSIGNED,
        ConsignmentStatus.CANCELLED,
        ConsignmentStatus.EXPIRED,
    },
    ConsignmentStatus.ASSIGNED: {
        ConsignmentStatus.PICKED_UP,
        ConsignmentStatus.CANCELLED,
    },
    ConsignmentStatus.PICKED_UP: {
        ConsignmentStatus.IN_TRANSIT,
        ConsignmentStatus.DELIVERED,
    },
    ConsignmentStatus.IN_TRANSIT: {
        ConsignmentStatus.DELIVERED,
    },
    ConsignmentStatus.DELIVERED: {
        ConsignmentStatus.SETTLED,
    },
    ConsignmentStatus.SETTLED: set(),
    ConsignmentStatus.CANCELLED: set(),
    ConsignmentStatus.EXPIRED: set(),
}


def ensure_consignment_transition(
    current: ConsignmentStatus,
    target: ConsignmentStatus,
) -> None:
    """Validate consignment lifecycle transition or raise 400 INVALID_STATE_TRANSITION."""
    allowed = ALLOWED_TRANSITIONS.get(current, set())
    if target not in allowed:
        raise AppError(
            400,
            "INVALID_STATE_TRANSITION",
            f"Cannot transition consignment from {current.value} to {target.value}.",
            {"current_status": current.value, "target_status": target.value},
        )
