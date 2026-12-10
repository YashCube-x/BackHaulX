"""Razorpay & RazorpayX sandbox-first gateway client (#59 / SURYANSH-03)."""

import hashlib
import hmac
from typing import Any
from uuid import uuid4

import httpx

from app.core.config import Settings, get_settings
from app.core.errors import AppError

_test_transport: httpx.AsyncBaseTransport | None = None


def set_razorpay_test_transport(transport: httpx.AsyncBaseTransport | None) -> None:
    """Inject httpx.MockTransport for offline tests without external credentials."""
    global _test_transport
    _test_transport = transport


def _effective_key_secret(settings: Settings) -> str:
    return (settings.razorpay_key_secret or settings.payment_webhook_secret).strip()


def _ensure_live_authorized(settings: Settings) -> None:
    mode = settings.razorpay_mode.strip().lower()
    if mode == "live" and not settings.razorpay_live_enabled:
        raise AppError(
            403,
            "LIVE_PAYMENTS_DISABLED",
            "Live money movement is disabled. Use sandbox mode until authorized.",
        )


def compute_checkout_signature(order_id: str, payment_id: str, secret: str) -> str:
    """Compute Razorpay checkout HMAC-SHA256 verification signature."""
    payload = f"{order_id}|{payment_id}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


async def create_razorpay_order(
    *,
    consignment_id: int,
    amount_inr: float,
    settings: Settings | None = None,
) -> dict[str, Any]:
    """Create a Razorpay order in sandbox mode (or local sandbox stub when keys are unset)."""
    cfg = settings or get_settings()
    _ensure_live_authorized(cfg)
    amount_paise = max(100, int(round(amount_inr * 100)))
    receipt = f"bhx_cons_{consignment_id}_{uuid4().hex[:8]}"

    if cfg.razorpay_key_id.strip() and cfg.razorpay_key_secret.strip():
        async with httpx.AsyncClient(
            transport=_test_transport,
            timeout=10.0,
            auth=(cfg.razorpay_key_id.strip(), cfg.razorpay_key_secret.strip()),
        ) as client:
            resp = await client.post(
                "https://api.razorpay.com/v1/orders",
                json={
                    "amount": amount_paise,
                    "currency": "INR",
                    "receipt": receipt,
                    "notes": {"consignment_id": str(consignment_id), "mode": cfg.razorpay_mode},
                },
            )
            if resp.status_code >= 400:
                raise AppError(
                    502,
                    "RAZORPAY_ORDER_FAILED",
                    f"Razorpay sandbox order creation failed ({resp.status_code}).",
                )
            data = resp.json()
            return {
                "order_id": data["id"],
                "amount_paise": int(data.get("amount", amount_paise)),
                "currency": str(data.get("currency", "INR")),
                "consignment_id": consignment_id,
                "mode": cfg.razorpay_mode.strip().lower(),
                "key_id": cfg.razorpay_key_id.strip(),
            }

    return {
        "order_id": f"order_sandbox_{consignment_id}_{uuid4().hex[:10]}",
        "amount_paise": amount_paise,
        "currency": "INR",
        "consignment_id": consignment_id,
        "mode": "sandbox",
        "key_id": "rzp_test_sandbox",
    }


def verify_razorpay_checkout_signature(
    *,
    order_id: str,
    payment_id: str,
    signature: str,
    settings: Settings | None = None,
) -> bool:
    """Verify Razorpay checkout HMAC-SHA256 signature safely in constant time."""
    cfg = settings or get_settings()
    expected = compute_checkout_signature(order_id, payment_id, _effective_key_secret(cfg))
    return hmac.compare_digest(signature.strip(), expected)


async def dispatch_razorpayx_payout(
    *,
    consignment_id: int,
    amount_inr: float,
    idempotency_key: str,
    simulate_failure: bool = False,
    max_attempts: int = 3,
    settings: Settings | None = None,
) -> dict[str, Any]:
    """Execute idempotent RazorpayX sandbox payout with deterministic retry loop."""
    cfg = settings or get_settings()
    _ensure_live_authorized(cfg)

    attempts = 0
    last_error: str | None = None
    for attempt in range(1, max(1, max_attempts) + 1):
        attempts = attempt
        if simulate_failure:
            last_error = "Simulated RazorpayX gateway timeout"
            continue

        if cfg.razorpay_key_id.strip() and cfg.razorpay_key_secret.strip() and cfg.razorpay_account_number.strip():
            async with httpx.AsyncClient(
                transport=_test_transport,
                timeout=10.0,
                auth=(cfg.razorpay_key_id.strip(), cfg.razorpay_key_secret.strip()),
            ) as client:
                resp = await client.post(
                    "https://api.razorpay.com/v1/payouts",
                    headers={"X-Payout-Idempotency": idempotency_key},
                    json={
                        "account_number": cfg.razorpay_account_number.strip(),
                        "amount": max(100, int(round(amount_inr * 100))),
                        "currency": "INR",
                        "mode": "IMPS",
                        "purpose": "payout",
                        "reference_id": f"bhx_cons_{consignment_id}",
                    },
                )
                if resp.status_code >= 500:
                    last_error = f"RazorpayX transient HTTP {resp.status_code}"
                    continue
                if resp.status_code >= 400:
                    raise AppError(
                        502,
                        "PAYOUT_GATEWAY_REJECTED",
                        f"RazorpayX rejected payout ({resp.status_code}).",
                    )
                data = resp.json()
                return {
                    "status": str(data.get("status", "processed")),
                    "payout_id": str(data.get("id", f"pout_sandbox_{uuid4().hex[:10]}")),
                    "attempts": attempts,
                }

        return {
            "status": "processed",
            "payout_id": f"pout_sandbox_{consignment_id}_{uuid4().hex[:8]}",
            "attempts": attempts,
        }

    return {
        "status": "failed",
        "payout_id": None,
        "attempts": attempts,
        "error": last_error or "Payout failed after retries",
    }
