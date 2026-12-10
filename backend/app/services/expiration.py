"""Safe consignment expiration sweep service (SURYANSH-02)."""

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import ConsignmentStatus, EscrowEventType, SettlementStatus
from app.models.logistics import Consignment
from app.services.escrow import record_escrow_event
from app.services.state_machine import ensure_consignment_transition


async def expire_stale_consignments(
    db: AsyncSession,
    *,
    as_of: datetime | None = None,
) -> list[int]:
    """Transition overdue unassigned CREATED/CORRIDOR_MATCHED loads to EXPIRED with idempotent refunds."""
    now = as_of or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)

    res = await db.execute(
        select(Consignment)
        .where(
            Consignment.status.in_(
                [ConsignmentStatus.CREATED, ConsignmentStatus.CORRIDOR_MATCHED]
            ),
            Consignment.assigned_trip_id.is_(None),
        )
        .order_by(Consignment.id.asc())
    )

    expired_ids: list[int] = []
    for item in res.scalars().all():
        win_end = (
            item.window_end.replace(tzinfo=timezone.utc)
            if item.window_end.tzinfo is None
            else item.window_end
        )
        if win_end > now:
            continue

        ensure_consignment_transition(item.status, ConsignmentStatus.EXPIRED)
        item.status = ConsignmentStatus.EXPIRED
        item.settlement_status = SettlementStatus.PENDING
        await record_escrow_event(
            db,
            event_type=EscrowEventType.REFUND,
            amount_inr=item.offered_rate,
            consignment_id=item.id,
            user_id=item.shipper_id,
            idempotency_key=f"expire-refund:consignment:{item.id}",
            metadata={"reason": "window_end_elapsed"},
        )
        expired_ids.append(item.id)

    if expired_ids:
        await db.commit()
    return expired_ids
