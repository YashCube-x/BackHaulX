"""Tests for SURYANSH-02: EXPIRED consignment lifecycle, sweep, and corridor exclusion."""

from datetime import datetime, timedelta, timezone

from httpx import AsyncClient
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import create_access_token, hash_password
from app.db.base import (
    ConsignmentStatus,
    EscrowEventType,
    SettlementStatus,
    UserRole,
)
from app.models.logistics import Consignment, EscrowLedgerEntry
from app.models.user import User
from app.services.geo import prune_corridor_consignments
from app.services.state_machine import ensure_consignment_transition


async def test_expire_stale_consignments_and_preserve_active(
    db_session: AsyncSession,
    client: AsyncClient,
    admin_user: User,
) -> None:
    seller = User(
        name="Expiry Seller",
        phone="+91 98111 44444",
        phone_normalized="+919811144444",
        email="expiry-seller@backhaulx.in",
        password_hash=hash_password("Pass@123"),
        role=UserRole.SELLER,
    )
    db_session.add(seller)
    await db_session.flush()

    now = datetime.now(timezone.utc)
    stale_created = Consignment(
        shipper_id=seller.id,
        title="Overdue Created",
        weight_kg=500,
        pickup_name="Agra",
        pickup_lat=27.1767,
        pickup_lon=78.0081,
        dropoff_name="Kanpur",
        dropoff_lat=26.4499,
        dropoff_lon=80.3319,
        window_start=now - timedelta(hours=12),
        window_end=now - timedelta(hours=1),
        market_rate_inr=3000.0,
        offered_rate=1600.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="1111",
        delivery_otp="2222",
        settlement_status=SettlementStatus.PENDING,
    )
    fresh_created = Consignment(
        shipper_id=seller.id,
        title="Active Created",
        weight_kg=500,
        pickup_name="Agra",
        pickup_lat=27.1767,
        pickup_lon=78.0081,
        dropoff_name="Kanpur",
        dropoff_lat=26.4499,
        dropoff_lon=80.3319,
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=3000.0,
        offered_rate=1600.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="3333",
        delivery_otp="4444",
        settlement_status=SettlementStatus.PENDING,
    )
    assigned_overdue = Consignment(
        shipper_id=seller.id,
        title="Assigned Must Not Expire",
        weight_kg=500,
        pickup_name="Agra",
        pickup_lat=27.1767,
        pickup_lon=78.0081,
        dropoff_name="Kanpur",
        dropoff_lat=26.4499,
        dropoff_lon=80.3319,
        window_start=now - timedelta(hours=12),
        window_end=now - timedelta(hours=1),
        market_rate_inr=3000.0,
        offered_rate=1600.0,
        status=ConsignmentStatus.ASSIGNED,
        pickup_otp="5555",
        delivery_otp="6666",
        settlement_status=SettlementStatus.ADVANCE_PAID,
    )
    db_session.add_all([stale_created, fresh_created, assigned_overdue])
    await db_session.commit()

    # Non-admin blocked
    seller_tok = create_access_token(seller.id, seller.role)
    forbidden = await client.post(
        "/api/v1/admin/consignments/expire-stale",
        headers={"Authorization": f"Bearer {seller_tok}"},
    )
    assert forbidden.status_code == 403

    # Corridor pruning excludes overdue loads even before sweep runs
    pruned = await prune_corridor_consignments(
        db_session,
        route_points=[(27.1767, 78.0081), (26.4499, 80.3319)],
        buffer_meters=15000,
        vehicle_capacity_kg=5000,
    )
    assert [c.id for c in pruned] == [fresh_created.id]

    # Admin triggers sweep -> stale_created becomes EXPIRED with refund; assigned & fresh untouched
    admin_tok = create_access_token(admin_user.id, admin_user.role)
    sweep1 = await client.post(
        "/api/v1/admin/consignments/expire-stale",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert sweep1.status_code == 200
    assert sweep1.json() == {"expired_count": 1, "expired_ids": [stale_created.id]}

    # Second sweep is idempotent (0 expired, no duplicate refund)
    sweep2 = await client.post(
        "/api/v1/admin/consignments/expire-stale",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert sweep2.status_code == 200
    assert sweep2.json() == {"expired_count": 0, "expired_ids": []}

    await db_session.refresh(stale_created)
    await db_session.refresh(fresh_created)
    await db_session.refresh(assigned_overdue)
    assert stale_created.status == ConsignmentStatus.EXPIRED
    assert fresh_created.status == ConsignmentStatus.CREATED
    assert assigned_overdue.status == ConsignmentStatus.ASSIGNED

    refunds = (
        await db_session.execute(
            select(EscrowLedgerEntry).where(
                EscrowLedgerEntry.consignment_id == stale_created.id,
                EscrowLedgerEntry.event_type == EscrowEventType.REFUND,
            )
        )
    ).scalars().all()
    assert len(refunds) == 1
    assert refunds[0].amount_inr == 1600.0

    # State machine rejects ASSIGNED -> EXPIRED and reassigning an EXPIRED load
    with pytest.raises(AppError):
        ensure_consignment_transition(ConsignmentStatus.ASSIGNED, ConsignmentStatus.EXPIRED)
    reassign_expired = await client.post(
        f"/api/v1/admin/consignments/{stale_created.id}/reassign",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"new_trip_id": None, "reason": "Test"},
    )
    assert reassign_expired.status_code == 400
    assert reassign_expired.json()["error_code"] == "INVALID_STATE_TRANSITION"
