"""Escrow ledger, idempotent payment webhooks, and GST/Trip invoice summary (Module 11)."""

import hashlib
import hmac
import json
import time
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import get_current_user, require_roles
from app.db.base import (
    ConsignmentStatus,
    DisputeStatus,
    EscrowEventType,
    SettlementStatus,
    UserRole,
)
from app.db.session import get_db
from app.models.logistics import (
    Consignment,
    DisputeClaim,
    EscrowLedgerEntry,
    PaymentOrder,
    PodRecord,
    ReturnTrip,
)
from app.models.user import User
from app.services.escrow import record_escrow_event
from app.services.razorpay_client import (
    create_razorpay_order,
    dispatch_razorpayx_payout,
    verify_razorpay_checkout_signature,
)
from app.services.uploads import sign_upload_url

router = APIRouter(prefix="/payments", tags=["Payments"])


class PaymentWebhookPayload(BaseModel):
    """RazorpayX / escrow sandbox callback payload."""

    idempotency_key: str = Field(..., min_length=4, max_length=128)
    event_type: EscrowEventType
    amount_inr: float = Field(..., gt=0)
    consignment_id: int | None = None
    trip_id: int | None = None
    user_id: int | None = None
    gateway_ref: str | None = None


@router.get("/ledger")
async def get_ledger(
    current_user: User = Depends(
        require_roles(UserRole.SELLER, UserRole.CUSTOMER, UserRole.DRIVER, UserRole.ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """Return escrow ledger entries scoped to the current user (or all for ADMIN)."""
    stmt = select(EscrowLedgerEntry).order_by(EscrowLedgerEntry.created_at.desc())
    if current_user.role != UserRole.ADMIN:
        stmt = stmt.where(EscrowLedgerEntry.user_id == current_user.id)
    res = await db.execute(stmt)
    return [
        {
            "id": e.id,
            "consignment_id": e.consignment_id,
            "trip_id": e.trip_id,
            "user_id": e.user_id,
            "event_type": e.event_type.value,
            "amount_inr": e.amount_inr,
            "gateway_ref": e.gateway_ref,
            "status": e.status,
            "created_at": e.created_at.isoformat(),
        }
        for e in res.scalars().all()
    ]


@router.post("/webhook")
async def payment_webhook(
    request: Request,
    x_backhaulx_signature: str | None = Header(default=None),
    x_razorpay_signature: str | None = Header(default=None),
    x_webhook_timestamp: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Idempotent sandbox payment/payout webhook verifying HMAC-SHA256 signature."""
    raw_body = await request.body()
    settings = get_settings()
    provided_sig = x_backhaulx_signature or x_razorpay_signature
    if not provided_sig:
        raise AppError(401, "MISSING_WEBHOOK_SIGNATURE", "Missing payment webhook signature.")

    if x_webhook_timestamp is not None:
        try:
            ts = int(x_webhook_timestamp.strip())
        except ValueError as exc:
            raise AppError(401, "INVALID_WEBHOOK_TIMESTAMP", "Invalid webhook timestamp.") from exc
        if abs(int(time.time()) - ts) > 300:
            raise AppError(401, "STALE_WEBHOOK_TIMESTAMP", "Webhook timestamp is outside the 5-minute replay window.")

    expected_sig = hmac.new(
        (settings.razorpay_webhook_secret or settings.payment_webhook_secret).encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(provided_sig.strip(), expected_sig):
        raise AppError(401, "INVALID_WEBHOOK_SIGNATURE", "Invalid payment webhook signature.")

    try:
        payload = PaymentWebhookPayload.model_validate(json.loads(raw_body.decode("utf-8")))
    except Exception as exc:
        raise AppError(422, "VALIDATION_ERROR", f"Invalid webhook payload: {exc}") from exc

    consignment: Consignment | None = None
    if payload.consignment_id is not None:
        cons_res = await db.execute(
            select(Consignment).where(Consignment.id == payload.consignment_id)
        )
        consignment = cons_res.scalar_one_or_none()
        if consignment is not None:
            expected_by_event = {
                EscrowEventType.SHIPPER_ESCROW_LOCK: consignment.offered_rate,
                EscrowEventType.REFUND: consignment.offered_rate,
                EscrowEventType.DRIVER_ADVANCE_60: round(consignment.offered_rate * 0.60, 2),
                EscrowEventType.DRIVER_SETTLEMENT_40: round(consignment.offered_rate * 0.40, 2),
            }
            expected_amt = expected_by_event.get(payload.event_type)
            if expected_amt is not None and abs(payload.amount_inr - expected_amt) > 1.0:
                raise AppError(
                    422,
                    "INVALID_WEBHOOK_AMOUNT",
                    f"Webhook amount {payload.amount_inr} does not match expected {expected_amt}.",
                )
            if (
                payload.trip_id is not None
                and consignment.assigned_trip_id is not None
                and payload.trip_id != consignment.assigned_trip_id
            ):
                raise AppError(
                    422,
                    "INVALID_WEBHOOK_TRIP",
                    "Webhook trip_id does not match consignment assignment.",
                )

    entry, created = await record_escrow_event(
        db,
        event_type=payload.event_type,
        amount_inr=payload.amount_inr,
        consignment_id=payload.consignment_id,
        trip_id=payload.trip_id,
        user_id=payload.user_id,
        idempotency_key=payload.idempotency_key,
        gateway_ref=payload.gateway_ref,
    )
    if created and consignment is not None:
        if payload.event_type == EscrowEventType.DRIVER_ADVANCE_60:
            consignment.settlement_status = SettlementStatus.ADVANCE_PAID
        elif payload.event_type == EscrowEventType.DRIVER_SETTLEMENT_40:
            consignment.settlement_status = SettlementStatus.SETTLED
    await db.commit()

    return {
        "status": "processed" if created else "duplicate_ignored",
        "ledger_id": entry.id,
        "idempotency_key": entry.idempotency_key,
    }


@router.get("/consignments/{id}/invoice")
async def get_consignment_invoice(
    id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Return structured GST & Trip Invoice summary for Module 11 Invoice UI."""
    res = await db.execute(select(Consignment).where(Consignment.id == id))
    consignment = res.scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")

    trip: ReturnTrip | None = None
    if consignment.assigned_trip_id is not None:
        t_res = await db.execute(
            select(ReturnTrip).where(ReturnTrip.id == consignment.assigned_trip_id)
        )
        trip = t_res.scalar_one_or_none()

    is_owner = consignment.shipper_id == current_user.id
    is_assigned_driver = trip is not None and trip.driver_id == current_user.id
    if current_user.role != UserRole.ADMIN and not (is_owner or is_assigned_driver):
        raise AppError(403, "FORBIDDEN", "You do not have access to this invoice.")

    pod_res = await db.execute(
        select(PodRecord).where(PodRecord.consignment_id == consignment.id)
    )
    pod = pod_res.scalar_one_or_none()

    gst_rate_pct = float(get_settings().gst_rate_pct)
    total_inr = round(consignment.offered_rate, 2)
    base_taxable_inr = round(total_inr / (1.0 + gst_rate_pct / 100.0), 2)
    gst_amount_inr = round(total_inr - base_taxable_inr, 2)
    cgst_inr = round(gst_amount_inr / 2.0, 2)
    sgst_inr = round(gst_amount_inr - cgst_inr, 2)

    return {
        "invoice_number": f"BHX-INV-{consignment.id:06d}",
        "sac_code": "996511",
        "gst_rate_pct": gst_rate_pct,
        "consignment_id": consignment.id,
        "tracking_code": consignment.tracking_code,
        "title": consignment.title,
        "status": consignment.status.value,
        "settlement_status": consignment.settlement_status.value,
        "pickup_name": consignment.pickup_name,
        "dropoff_name": consignment.dropoff_name,
        "weight_kg": consignment.weight_kg,
        "market_benchmark_inr": consignment.market_rate_inr,
        "savings_inr": round(max(0.0, consignment.market_rate_inr - total_inr), 2),
        "taxable_amount_inr": base_taxable_inr,
        "cgst_9_pct_inr": cgst_inr,
        "sgst_9_pct_inr": sgst_inr,
        "total_invoice_inr": total_inr,
        "trip_id": consignment.assigned_trip_id,
        "pod_photo_url": sign_upload_url(pod.pod_photo_url) if pod else None,
        "delivered_at": pod.delivered_at.isoformat() if (pod and pod.delivered_at) else None,
        "issued_at": consignment.created_at.isoformat(),
    }


class CheckoutOrderRequest(BaseModel):
    consignment_id: int


class CheckoutVerifyRequest(BaseModel):
    consignment_id: int
    razorpay_order_id: str = Field(..., min_length=4, max_length=128)
    razorpay_payment_id: str = Field(..., min_length=4, max_length=128)
    razorpay_signature: str = Field(..., min_length=16, max_length=256)


class PayoutRetryRequest(BaseModel):
    event_type: EscrowEventType
    simulate_failure: bool = False


@router.post("/checkout/order")
async def create_checkout_order(
    body: CheckoutOrderRequest,
    current_user: User = Depends(require_roles(UserRole.SELLER, UserRole.CUSTOMER, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Create and persist a sandbox Razorpay checkout order bound to consignment & amount."""
    res = await db.execute(select(Consignment).where(Consignment.id == body.consignment_id))
    consignment = res.scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")
    if current_user.role != UserRole.ADMIN and consignment.shipper_id != current_user.id:
        raise AppError(403, "FORBIDDEN", "You can only create checkout orders for your own consignments.")
    if consignment.status in {ConsignmentStatus.CANCELLED, ConsignmentStatus.EXPIRED}:
        raise AppError(
            409,
            "CONSIGNMENT_NOT_PAYABLE",
            f"Cannot create payment order for consignment in {consignment.status.value} state.",
        )

    order = await create_razorpay_order(
        consignment_id=consignment.id,
        amount_inr=consignment.offered_rate,
    )
    db.add(
        PaymentOrder(
            order_id=order["order_id"],
            consignment_id=consignment.id,
            amount_paise=int(order["amount_paise"]),
            currency=str(order["currency"]),
            mode=str(order["mode"]),
            status="CREATED",
        )
    )
    await db.commit()
    return order


@router.post("/checkout/verify")
async def verify_checkout_payment(
    body: CheckoutVerifyRequest,
    current_user: User = Depends(require_roles(UserRole.SELLER, UserRole.CUSTOMER, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Verify Razorpay checkout signature, order binding, and record single escrow lock."""
    res = await db.execute(select(Consignment).where(Consignment.id == body.consignment_id))
    consignment = res.scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")
    if current_user.role != UserRole.ADMIN and consignment.shipper_id != current_user.id:
        raise AppError(403, "FORBIDDEN", "You cannot verify payments for another shipper.")

    order_row = (
        await db.execute(
            select(PaymentOrder).where(PaymentOrder.order_id == body.razorpay_order_id)
        )
    ).scalar_one_or_none()
    if order_row is None:
        raise AppError(404, "PAYMENT_ORDER_NOT_FOUND", "Checkout order not found.")
    if order_row.consignment_id != consignment.id:
        raise AppError(
            422,
            "ORDER_CONSIGNMENT_MISMATCH",
            "Payment order does not belong to this consignment.",
        )
    expected_paise = max(100, int(round(consignment.offered_rate * 100)))
    if order_row.amount_paise != expected_paise:
        raise AppError(
            422,
            "ORDER_AMOUNT_MISMATCH",
            "Payment order amount does not match consignment offered rate.",
        )

    if not verify_razorpay_checkout_signature(
        order_id=body.razorpay_order_id,
        payment_id=body.razorpay_payment_id,
        signature=body.razorpay_signature,
    ):
        raise AppError(401, "INVALID_PAYMENT_SIGNATURE", "Invalid Razorpay checkout signature.")

    entry, created = await record_escrow_event(
        db,
        event_type=EscrowEventType.SHIPPER_ESCROW_LOCK,
        amount_inr=consignment.offered_rate,
        consignment_id=consignment.id,
        user_id=consignment.shipper_id,
        idempotency_key=f"escrow-lock:consignment:{consignment.id}",
        gateway_ref=body.razorpay_payment_id,
        metadata={"order_id": body.razorpay_order_id},
    )
    if not created and entry.gateway_ref is None:
        entry.gateway_ref = body.razorpay_payment_id
        try:
            meta = json.loads(entry.metadata_json or "{}")
        except ValueError:
            meta = {}
        meta["order_id"] = body.razorpay_order_id
        entry.metadata_json = json.dumps(meta)

    order_row.status = "PAID"
    await db.commit()
    return {
        "verified": True,
        "ledger_id": entry.id,
        "settlement_status": consignment.settlement_status.value,
    }


@router.post("/payouts/{consignment_id}/retry")
async def retry_driver_payout(
    consignment_id: int,
    body: PayoutRetryRequest,
    _: User = Depends(require_roles(UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Admin endpoint to retry sandbox RazorpayX driver payouts idempotently."""
    if body.simulate_failure and get_settings().environment.strip().lower() != "test":
        raise AppError(
            403,
            "SIMULATE_FAILURE_TEST_ONLY",
            "simulate_failure is only permitted in test environments.",
        )
    if body.event_type not in (EscrowEventType.DRIVER_ADVANCE_60, EscrowEventType.DRIVER_SETTLEMENT_40):
        raise AppError(
            422,
            "INVALID_PAYOUT_EVENT",
            "Payout retry requires DRIVER_ADVANCE_60 or DRIVER_SETTLEMENT_40.",
        )
    res = await db.execute(select(Consignment).where(Consignment.id == consignment_id))
    consignment = res.scalar_one_or_none()
    if consignment is None:
        raise AppError(404, "CONSIGNMENT_NOT_FOUND", "Consignment not found.")

    if consignment.settlement_status == SettlementStatus.ON_HOLD:
        raise AppError(
            409,
            "SETTLEMENT_ON_HOLD",
            "Consignment settlement is ON_HOLD due to an active dispute.",
        )

    active_dispute = (
        await db.execute(
            select(DisputeClaim).where(
                DisputeClaim.consignment_id == consignment.id,
                DisputeClaim.status.in_(
                    [
                        DisputeStatus.OPEN,
                        DisputeStatus.UNDER_REVIEW,
                        DisputeStatus.RESOLVED_REFUND,
                    ]
                ),
            )
        )
    ).scalar_one_or_none()
    if active_dispute is not None:
        raise AppError(
            409,
            "SETTLEMENT_ON_HOLD",
            "Cannot process driver payout while a dispute is open or refunded.",
        )

    refund_row = (
        await db.execute(
            select(EscrowLedgerEntry).where(
                EscrowLedgerEntry.consignment_id == consignment.id,
                EscrowLedgerEntry.event_type == EscrowEventType.REFUND,
                EscrowLedgerEntry.status == "COMPLETED",
            )
        )
    ).scalar_one_or_none()
    if refund_row is not None or consignment.status in {
        ConsignmentStatus.CANCELLED,
        ConsignmentStatus.EXPIRED,
    }:
        raise AppError(
            409,
            "PAYOUT_BLOCKED_REFUNDED",
            "Consignment has been cancelled, expired, or refunded; driver payout is blocked.",
        )

    ratio = 0.60 if body.event_type == EscrowEventType.DRIVER_ADVANCE_60 else 0.40
    amount_inr = round(consignment.offered_rate * ratio, 2)
    idem_key = f"payout:{consignment.id}:{body.event_type.value}"

    existing_payout = (
        await db.execute(
            select(EscrowLedgerEntry).where(
                EscrowLedgerEntry.idempotency_key == idem_key,
                EscrowLedgerEntry.status == "COMPLETED",
            )
        )
    ).scalar_one_or_none()
    if existing_payout is not None:
        return {
            "status": "duplicate_ignored",
            "payout_id": existing_payout.gateway_ref,
            "attempts": 0,
            "ledger_id": existing_payout.id,
        }

    result = await dispatch_razorpayx_payout(
        consignment_id=consignment.id,
        amount_inr=amount_inr,
        idempotency_key=idem_key,
        simulate_failure=body.simulate_failure,
    )
    if result["status"] != "processed":
        await record_escrow_event(
            db,
            event_type=body.event_type,
            amount_inr=amount_inr,
            consignment_id=consignment.id,
            trip_id=consignment.assigned_trip_id,
            idempotency_key=f"{idem_key}:failed:{uuid4().hex[:8]}",
            status="FAILED",
            metadata={"error": result.get("error"), "attempts": result["attempts"]},
        )
        await db.commit()
        raise AppError(502, "PAYOUT_GATEWAY_FAILED", str(result.get("error", "Payout failed.")))

    entry, _ = await record_escrow_event(
        db,
        event_type=body.event_type,
        amount_inr=amount_inr,
        consignment_id=consignment.id,
        trip_id=consignment.assigned_trip_id,
        idempotency_key=idem_key,
        gateway_ref=result["payout_id"],
        status="COMPLETED",
        metadata={"attempts": result["attempts"]},
    )
    if body.event_type == EscrowEventType.DRIVER_ADVANCE_60:
        consignment.settlement_status = SettlementStatus.ADVANCE_PAID
    else:
        consignment.settlement_status = SettlementStatus.SETTLED
    await db.commit()
    return {
        "status": "processed",
        "payout_id": result["payout_id"],
        "attempts": result["attempts"],
        "ledger_id": entry.id,
    }
