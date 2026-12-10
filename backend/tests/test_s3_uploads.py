"""Tests for SURYANSH-04: pluggable S3/R2 object storage adapter and local fallback."""

from pathlib import Path

from httpx import AsyncClient, MockTransport, Request, Response
import pytest

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.services.uploads import (
    build_s3_presigned_get_url,
    set_s3_test_transport,
    sign_stored_url,
)


async def test_s3_storage_upload_and_presigned_url_without_real_cloud(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured: list[tuple[str, str, bytes]] = []

    def handler(request: Request) -> Response:
        captured.append((request.method, str(request.url), request.content))
        assert request.headers["Authorization"].startswith("AWS4-HMAC-SHA256 ")
        assert "x-amz-date" in request.headers
        return Response(200)

    s3_settings = Settings(
        storage_backend="s3",
        s3_bucket="backhaulx-dev-bucket",
        s3_region="auto",
        s3_endpoint_url="https://r2.example.invalid",
        s3_access_key_id="test-access-key",
        s3_secret_access_key="test-secret-key",
        s3_presign_ttl_seconds=900,
    )
    monkeypatch.setattr("app.services.uploads.get_settings", lambda: s3_settings)
    set_s3_test_transport(MockTransport(handler))
    try:
        reg = await client.post(
            "/api/v1/auth/register",
            json={
                "name": "S3 Driver",
                "phone": "+91 98123 11111",
                "email": "s3.driver@example.com",
                "password": "Password@123",
                "role": "DRIVER",
            },
        )
        token = reg.json()["access_token"]
        payload = b"\xff\xd8\xff\xe0jpegdata"
        up = await client.post(
            "/api/v1/uploads",
            headers={"Authorization": f"Bearer {token}"},
            data={"purpose": "KYC_DOC"},
            files={"file": ("dl.jpg", payload, "image/jpeg")},
        )
        assert up.status_code == 200
        url = up.json()["url"]
        assert url.startswith("https://r2.example.invalid/backhaulx-dev-bucket/kyc/")
        assert "X-Amz-Algorithm=AWS4-HMAC-SHA256" in url
        assert "X-Amz-Signature=" in url
        assert len(captured) == 1
        assert captured[0][0] == "PUT"
        assert captured[0][2] == payload

        presigned = sign_stored_url("s3://backhaulx-dev-bucket/pod/sample.jpg")
        assert presigned is not None
        assert "X-Amz-Credential=test-access-key" in presigned
    finally:
        set_s3_test_transport(None)


async def test_s3_missing_credentials_and_local_fallback(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    bad_cfg = Settings(storage_backend="s3", s3_bucket="", s3_endpoint_url="")
    with pytest.raises(AppError) as exc_info:
        build_s3_presigned_get_url("kyc/test.jpg", settings=bad_cfg)
    assert exc_info.value.error_code == "STORAGE_CONFIG_ERROR"

    assert sign_stored_url("/uploads/pod/local.jpg") == "/uploads/pod/local.jpg"
    assert get_settings().storage_backend == "local"
    assert tmp_path.exists()
