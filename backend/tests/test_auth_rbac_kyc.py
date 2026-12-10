"""Tests for Module 1: Auth, RBAC, Driver KYC, and Error Format."""

from datetime import timedelta

from fastapi import Depends
from httpx import AsyncClient
import pytest

from app.core.security import create_access_token, require_verified_driver
from app.db.base import UserRole
from app.main import app
from app.models.user import User


def _assert_standard_error(body: dict, expected_code: str) -> None:
    assert set(body.keys()) == {"error_code", "message", "details"}
    assert body["error_code"] == expected_code
    assert isinstance(body["message"], str) and len(body["message"]) > 0
    assert isinstance(body["details"], dict)


async def test_public_register_allows_seller_and_driver_only(client: AsyncClient) -> None:
    seller_res = await client.post(
        "/api/v1/auth/register",
        json={
            "name": "Agra Seller",
            "phone": "+91 98111 00001",
            "email": "seller@example.com",
            "password": "Password@123",
            "role": "SELLER",
        },
    )
    assert seller_res.status_code == 201
    seller_data = seller_res.json()
    assert set(seller_data.keys()) == {"user_id", "role", "access_token"}
    assert seller_data["role"] == "SELLER"

    driver_res = await client.post(
        "/api/v1/auth/register",
        json={
            "name": "Highway Driver",
            "phone": "+91 98111 00002",
            "email": "driver@example.com",
            "password": "Password@123",
            "role": "DRIVER",
        },
    )
    assert driver_res.status_code == 201
    assert driver_res.json()["role"] == "DRIVER"

    for blocked_role in ("ADMIN", "HUB_STAFF", "CUSTOMER"):
        bad_res = await client.post(
            "/api/v1/auth/register",
            json={
                "name": "Blocked User",
                "phone": f"+91 98111 0001{blocked_role[0]}",
                "email": f"{blocked_role.lower()}@example.com",
                "password": "Password@123",
                "role": blocked_role,
            },
        )
        assert bad_res.status_code == 403
        _assert_standard_error(bad_res.json(), "ROLE_NOT_ALLOWED")


async def test_duplicate_registration_returns_409(client: AsyncClient) -> None:
    payload = {
        "name": "Seller One",
        "phone": "+91 98222 11111",
        "email": "dup@example.com",
        "password": "Password@123",
        "role": "SELLER",
    }
    first = await client.post("/api/v1/auth/register", json=payload)
    assert first.status_code == 201

    second = await client.post("/api/v1/auth/register", json=payload)
    assert second.status_code == 409
    _assert_standard_error(second.json(), "USER_ALREADY_EXISTS")


async def test_login_by_email_and_normalized_phone(client: AsyncClient) -> None:
    await client.post(
        "/api/v1/auth/register",
        json={
            "name": "Rajesh Kumar",
            "phone": "+91 98765 43210",
            "email": "rajesh@example.com",
            "password": "Password@123",
            "role": "DRIVER",
        },
    )

    # Login by phone without spaces
    res_phone = await client.post(
        "/api/v1/auth/login",
        json={"phone_or_email": "+919876543210", "password": "Password@123"},
    )
    assert res_phone.status_code == 200
    body = res_phone.json()
    assert set(body.keys()) == {"access_token", "refresh_token", "user"}
    assert set(body["user"].keys()) == {"id", "name", "phone", "email", "role", "kyc_status"}
    assert body["user"]["role"] == "DRIVER"
    assert body["user"]["kyc_status"] == "PENDING"

    # Login by email
    res_email = await client.post(
        "/api/v1/auth/login",
        json={"phone_or_email": "rajesh@example.com", "password": "Password@123"},
    )
    assert res_email.status_code == 200

    # Wrong password
    bad = await client.post(
        "/api/v1/auth/login",
        json={"phone_or_email": "rajesh@example.com", "password": "wrong"},
    )
    assert bad.status_code == 401
    _assert_standard_error(bad.json(), "INVALID_CREDENTIALS")


async def test_rbac_guards_and_expired_jwt(
    client: AsyncClient, admin_user: User
) -> None:
    # Unauthenticated -> 401
    unauth = await client.post(
        "/api/v1/drivers/kyc",
        json={
            "license_no": "UP8020150012345",
            "vehicle_reg": "UP-80-BT-4921",
            "capacity_kg": 18000,
            "doc_url": "/uploads/dl.pdf",
        },
    )
    assert unauth.status_code == 401
    _assert_standard_error(unauth.json(), "UNAUTHORIZED")

    # Seller cannot access driver KYC or admin endpoints -> 403
    seller_reg = await client.post(
        "/api/v1/auth/register",
        json={
            "name": "Seller",
            "phone": "+91 98333 11111",
            "email": "seller-rbac@example.com",
            "password": "Password@123",
            "role": "SELLER",
        },
    )
    seller_token = seller_reg.json()["access_token"]
    seller_headers = {"Authorization": f"Bearer {seller_token}"}

    for_driver = await client.post(
        "/api/v1/drivers/kyc",
        headers=seller_headers,
        json={
            "license_no": "UP8020150012345",
            "vehicle_reg": "UP-80-BT-4921",
            "capacity_kg": 18000,
            "doc_url": "/uploads/dl.pdf",
        },
    )
    assert for_driver.status_code == 403
    _assert_standard_error(for_driver.json(), "FORBIDDEN")

    for_admin = await client.patch(
        "/api/v1/admin/drivers/1/kyc",
        headers=seller_headers,
        json={"status": "VERIFIED"},
    )
    assert for_admin.status_code == 403
    _assert_standard_error(for_admin.json(), "FORBIDDEN")

    # Expired token -> 401 TOKEN_EXPIRED
    from app.core.security import _create_token

    expired = _create_token(
        user_id=admin_user.id,
        role=UserRole.ADMIN,
        token_type="access",
        expires_delta=timedelta(minutes=-5),
    )
    exp_res = await client.post(
        "/api/v1/admin/users",
        headers={"Authorization": f"Bearer {expired}"},
        json={
            "name": "Hub Staff",
            "phone": "+91 98444 11111",
            "email": "hub@backhaulx.in",
            "password": "Password@123",
            "role": "HUB_STAFF",
        },
    )
    assert exp_res.status_code == 401
    _assert_standard_error(exp_res.json(), "TOKEN_EXPIRED")


async def test_driver_kyc_flow_and_verified_driver_guard(
    client: AsyncClient, admin_user: User
) -> None:
    # Register a driver
    drv_res = await client.post(
        "/api/v1/auth/register",
        json={
            "name": "Test Driver",
            "phone": "+91 98555 11111",
            "email": "drv-kyc@example.com",
            "password": "Password@123",
            "role": "DRIVER",
        },
    )
    driver_id = drv_res.json()["user_id"]
    drv_headers = {"Authorization": f"Bearer {drv_res.json()['access_token']}"}
    admin_headers = {
        "Authorization": f"Bearer {create_access_token(admin_user.id, UserRole.ADMIN)}"
    }

    # Driver cannot approve own KYC
    self_approve = await client.patch(
        f"/api/v1/admin/drivers/{driver_id}/kyc",
        headers=drv_headers,
        json={"status": "VERIFIED"},
    )
    assert self_approve.status_code == 403
    _assert_standard_error(self_approve.json(), "FORBIDDEN")

    # Before KYC submission, newly registered driver starts with kyc_status=PENDING
    me_before = await client.get("/api/v1/auth/me", headers=drv_headers)
    assert me_before.status_code == 200
    assert me_before.json()["kyc_status"] == "PENDING"

    # Submit KYC
    kyc_res = await client.post(
        "/api/v1/drivers/kyc",
        headers=drv_headers,
        json={
            "license_no": "up8020150012345",
            "vehicle_reg": "up-80-bt-4921",
            "capacity_kg": 18000,
            "doc_url": "/uploads/dl-rc.pdf",
        },
    )
    assert kyc_res.status_code == 200
    assert kyc_res.json() == {"kyc_status": "PENDING"}

    me_pending = await client.get("/api/v1/auth/me", headers=drv_headers)
    assert me_pending.status_code == 200
    assert me_pending.json()["kyc_status"] == "PENDING"

    # Register a temporary test-only route using require_verified_driver
    @app.get("/_test/verified-driver-only")
    async def _verified_only(_: User = Depends(require_verified_driver)) -> dict:
        return {"ok": True}

    try:
        blocked = await client.get("/_test/verified-driver-only", headers=drv_headers)
        assert blocked.status_code == 403
        _assert_standard_error(blocked.json(), "DRIVER_KYC_NOT_VERIFIED")

        # Admin approves KYC
        approved = await client.patch(
            f"/api/v1/admin/drivers/{driver_id}/kyc",
            headers=admin_headers,
            json={"status": "VERIFIED"},
        )
        assert approved.status_code == 200
        assert approved.json() == {"driver_id": driver_id, "kyc_status": "VERIFIED"}

        me_verified = await client.get("/api/v1/auth/me", headers=drv_headers)
        assert me_verified.status_code == 200
        assert me_verified.json()["kyc_status"] == "VERIFIED"

        allowed = await client.get("/_test/verified-driver-only", headers=drv_headers)
        assert allowed.status_code == 200
        assert allowed.json() == {"ok": True}
    finally:
        app.router.routes.pop()


async def test_admin_can_create_hub_staff_and_admin(
    client: AsyncClient, admin_user: User
) -> None:
    admin_headers = {
        "Authorization": f"Bearer {create_access_token(admin_user.id, UserRole.ADMIN)}"
    }
    res = await client.post(
        "/api/v1/admin/users",
        headers=admin_headers,
        json={
            "name": "Etawah Dhaba Hub",
            "phone": "+91 98666 11111",
            "email": "hub.etawah@backhaulx.in",
            "password": "Password@123",
            "role": "HUB_STAFF",
        },
    )
    assert res.status_code == 201
    assert res.json()["role"] == "HUB_STAFF"
    assert res.json()["kyc_status"] is None


async def test_refresh_token_rotation_and_logout_revocation(client: AsyncClient) -> None:
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "name": "Refresh Seller",
            "phone": "+91 98777 11111",
            "email": "refresh@example.com",
            "password": "Password@123",
            "role": "SELLER",
        },
    )
    assert reg.status_code == 201
    login = await client.post(
        "/api/v1/auth/login",
        json={"phone_or_email": "refresh@example.com", "password": "Password@123"},
    )
    assert login.status_code == 200
    access_1 = login.json()["access_token"]
    refresh_1 = login.json()["refresh_token"]

    ref = await client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_1})
    assert ref.status_code == 200
    access_2 = ref.json()["access_token"]
    refresh_2 = ref.json()["refresh_token"]
    assert access_2 != access_1
    assert refresh_2 != refresh_1

    # Reusing rotated refresh_1 must fail
    reuse = await client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_1})
    assert reuse.status_code == 401
    assert reuse.json()["error_code"] == "TOKEN_REVOKED"

    # Logout revokes access_2 and refresh_2
    out = await client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {access_2}"},
        json={"refresh_token": refresh_2},
    )
    assert out.status_code == 200

    me_after = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {access_2}"},
    )
    assert me_after.status_code == 401
    assert me_after.json()["error_code"] == "TOKEN_REVOKED"


async def test_refresh_cookie_mode_accepts_empty_json_body(client: AsyncClient) -> None:
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "name": "Cookie Seller",
            "phone": "+91 98777 22222",
            "email": "cookie-refresh@example.com",
            "password": "Password@123",
            "role": "SELLER",
        },
    )
    assert reg.status_code == 201

    login = await client.post(
        "/api/v1/auth/login",
        headers={"X-Auth-Mode": "cookie"},
        json={"phone_or_email": "cookie-refresh@example.com", "password": "Password@123"},
    )
    assert login.status_code == 200
    assert "bhx_refresh_token" in login.cookies

    # Sending {} in cookie mode must succeed without 422.
    ref = await client.post("/api/v1/auth/refresh", json={})
    assert ref.status_code == 200
    assert ref.json()["access_token"] != login.json()["access_token"]

    # Without a cookie and with {}, backend returns 401 UNAUTHORIZED (not 422).
    client.cookies.clear()
    no_cookie = await client.post("/api/v1/auth/refresh", json={})
    assert no_cookie.status_code == 401
    assert no_cookie.json()["error_code"] == "UNAUTHORIZED"


def test_production_settings_reject_default_secrets(monkeypatch) -> None:
    import pytest
    from app.core.config import Settings

    monkeypatch.delenv("JWT_SECRET", raising=False)
    monkeypatch.delenv("BOT_WEBHOOK_SECRET", raising=False)
    monkeypatch.delenv("PAYMENT_WEBHOOK_SECRET", raising=False)
    with pytest.raises(ValueError, match="JWT_SECRET"):
        Settings(_env_file=None, environment="production")
