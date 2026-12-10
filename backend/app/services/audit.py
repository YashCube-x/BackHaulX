"""Immutable audit trail helper for Ops Admin actions (Module 10)."""

import json
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.logistics import AuditLog
from app.models.user import User


def record_audit_log(
    db: AsyncSession,
    *,
    actor: User,
    action: str,
    target_type: str,
    target_id: int | str,
    details: dict[str, Any] | None = None,
) -> AuditLog:
    """Append an immutable AuditLog entry to the active DB session."""
    entry = AuditLog(
        actor_user_id=actor.id,
        actor_role=actor.role.value,
        action=action,
        target_type=target_type,
        target_id=str(target_id),
        details_json=json.dumps(details or {}),
    )
    db.add(entry)
    return entry
