"""Escrow & settlement ledger service with idempotency protection (Module 11)."""

import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import EscrowEventType
from app.models.logistics import EscrowLedgerEntry


async def record_escrow_event(
    db: AsyncSession,
    *,
    event_type: EscrowEventType,
    amount_inr: float,
    consignment_id: int | None = None,
    trip_id: int | None = None,
    user_id: int | None = None,
    idempotency_key: str | None = None,
    gateway_ref: str | None = None,
    status: str = "COMPLETED",
    metadata: dict[str, Any] | None = None,
) -> tuple[EscrowLedgerEntry, bool]:
    """Insert an escrow ledger entry idempotently. Returns (entry, created_flag)."""
    if idempotency_key:
        existing = await db.execute(
            select(EscrowLedgerEntry).where(
                EscrowLedgerEntry.idempotency_key == idempotency_key
            )
        )
        found = existing.scalar_one_or_none()
        if found is not None:
            return found, False

    entry = EscrowLedgerEntry(
        consignment_id=consignment_id,
        trip_id=trip_id,
        user_id=user_id,
        event_type=event_type,
        amount_inr=round(float(amount_inr), 2),
        idempotency_key=idempotency_key,
        gateway_ref=gateway_ref,
        status=status,
        metadata_json=json.dumps(metadata or {}),
    )
    db.add(entry)
    await db.flush()
    return entry, True
