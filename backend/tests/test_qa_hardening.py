"""Regression tests for QA bugs #65, #66, #67, #68, and #69."""

import socket

import httpx
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.__main__ import create_dualstack_socket
from app.core.security import hash_password
from app.db.base import ConsignmentStatus, SettlementStatus, UserRole
from app.db.types import point_ewkt
from app.main import create_app
from app.models.logistics import Consignment
from app.models.user import User


async def test_track_bhx_code_and_numeric_auth_guard_65(
    db_session: AsyncSession,
    client: AsyncClient,
) -> None:
    """#65: Unknown BHX codes return 404 (not 422), and unauthenticated numeric IDs return 404."""
    missing = await client.get("/api/v1/consignments/BHX-NONEXIST1/track")
    assert missing.status_code == 404
    assert missing.json()["error_code"] == "CONSIGNMENT_NOT_FOUND"

    seller = User(
        name="Track Guard Seller",
        phone="+91 98100 11223",
        phone_normalized="+919810011223",
        email="track-guard@backhaulx.in",
        password_hash=hash_password("Seller@2026"),
        role=UserRole.SELLER,
    )
    db_session.add(seller)
    await db_session.flush()

    from datetime import datetime, timedelta, timezone

    now = datetime.now(timezone.utc)
    cons = Consignment(
        shipper_id=seller.id,
        title="Leather Soles",
        weight_kg=500.0,
        pickup_name="Agra",
        pickup_lat=27.1767,
        pickup_lon=78.0081,
        dropoff_name="Kanpur",
        dropoff_lat=26.4499,
        dropoff_lon=80.3319,
        pickup_geom=point_ewkt(78.0081, 27.1767),
        dropoff_geom=point_ewkt(80.3319, 26.4499),
        window_start=now,
        window_end=now + timedelta(hours=8),
        market_rate_inr=3000.0,
        offered_rate=1400.0,
        status=ConsignmentStatus.CREATED,
        pickup_otp="1111",
        delivery_otp="2222",
        settlement_status=SettlementStatus.PENDING,
    )
    db_session.add(cons)
    await db_session.commit()
    await db_session.refresh(cons)

    unauth_num = await client.get(f"/api/v1/consignments/{cons.id}/track")
    assert unauth_num.status_code == 404
    assert unauth_num.json()["error_code"] == "CONSIGNMENT_NOT_FOUND"

    pub_code = await client.get(f"/api/v1/consignments/{cons.tracking_code}/track")
    assert pub_code.status_code == 200
    assert pub_code.json()["tracking_code"] == cons.tracking_code
    assert pub_code.json()["trip_id"] is None
    assert "ws_token" in pub_code.json()


async def test_500_includes_cors_and_unmatched_404_uses_standard_envelope_66_67() -> None:
    """#66 & #67: Unmatched 404 uses standard JSON envelope and unhandled 500 preserves CORS headers."""
    test_app = create_app()

    @test_app.get("/_test_boom")
    async def _boom() -> None:
        raise RuntimeError("Simulated database outage")

    transport = ASGITransport(app=test_app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        res_404 = await ac.get("/api/v1/hub/nonexistent-qa-route")
        assert res_404.status_code == 404
        body_404 = res_404.json()
        assert set(body_404.keys()) == {"error_code", "message", "details"}
        assert body_404["error_code"] == "HTTP_404"

        res_500 = await ac.get(
            "/_test_boom",
            headers={"Origin": "http://localhost:3000"},
        )
        assert res_500.status_code == 500
        assert res_500.headers.get("access-control-allow-origin") == "http://localhost:3000"
        assert res_500.headers.get("access-control-allow-credentials") == "true"
        body_500 = res_500.json()
        assert body_500["error_code"] == "INTERNAL_SERVER_ERROR"


async def test_uploads_unauthenticated_blocked_68(client: AsyncClient) -> None:
    """#68: Unauthenticated GET /uploads/{prefix}/{filename} is rejected with 401 UNAUTHORIZED."""
    res = await client.get("/uploads/kyc/test.jpg")
    assert res.status_code == 401
    assert res.json()["error_code"] == "UNAUTHORIZED"


def test_dualstack_socket_accepts_ipv4_and_ipv6_69() -> None:
    """#69: Dual-stack socket helper binds ephemeral port and accepts 127.0.0.1 & ::1 fast."""
    sock = create_dualstack_socket(0)
    try:
        port = sock.getsockname()[1]
        with socket.create_connection(("127.0.0.1", port), timeout=1.0) as c4:
            assert c4.getpeername()[1] == port
        if socket.has_ipv6:
            with socket.create_connection(("::1", port), timeout=1.0) as c6:
                assert c6.getpeername()[1] == port
    finally:
        sock.close()
