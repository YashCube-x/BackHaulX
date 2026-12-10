"""Tests for Section A2: POST /api/v1/uploads."""

from pathlib import Path

from httpx import AsyncClient
import pytest

from app.core.config import get_settings
from app.services.uploads import sign_upload_url


@pytest.fixture
def isolated_upload_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Use a temporary upload folder during tests."""
    settings = get_settings()
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path / "uploads"))
    return tmp_path / "uploads"


async def _register_driver_headers(client: AsyncClient) -> dict[str, str]:
    res = await client.post(
        "/api/v1/auth/register",
        json={
            "name": "Upload Driver",
            "phone": "+91 98123 45678",
            "email": "upload.drv@example.com",
            "password": "Password@123",
            "role": "DRIVER",
        },
    )
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


async def test_uploads_require_auth(client: AsyncClient) -> None:
    res = await client.post(
        "/api/v1/uploads",
        data={"purpose": "KYC_DOC"},
        files={"file": ("dl.jpg", b"\xff\xd8\xff\xe0test", "image/jpeg")},
    )
    assert res.status_code == 401
    assert res.json()["error_code"] == "UNAUTHORIZED"


async def test_upload_valid_jpeg_png_pdf_and_random_filenames(
    client: AsyncClient, isolated_upload_dir: Path
) -> None:
    headers = await _register_driver_headers(client)

    samples = [
        ("KYC_DOC", "../../evil.jpg", b"\xff\xd8\xff\xe0jpegdata", ".jpg"),
        ("POD_PHOTO", "photo.png", b"\x89PNG\r\n\x1a\npngdata", ".png"),
        ("KYC_DOC", "rc.pdf", b"%PDF-1.4\npdfdata", ".pdf"),
    ]
    for purpose, orig_name, payload, expected_ext in samples:
        res = await client.post(
            "/api/v1/uploads",
            headers=headers,
            data={"purpose": purpose},
            files={"file": (orig_name, payload, "application/octet-stream")},
        )
        assert res.status_code == 200
        url = res.json()["url"]
        assert url.startswith("/uploads/")
        assert url.endswith(expected_ext)
        assert "evil" not in url

        unauth = await client.get(url)
        assert unauth.status_code == 401

        fetched = await client.get(url, headers=headers)
        assert fetched.status_code == 200
        assert fetched.content == payload

        signed_url = sign_upload_url(url)
        assert signed_url is not None and "sig=" in signed_url
        signed_res = await client.get(signed_url)
        assert signed_res.status_code == 200
        assert signed_res.content == payload


async def test_uploads_reject_seller_role(
    client: AsyncClient, isolated_upload_dir: Path
) -> None:
    seller = await client.post(
        "/api/v1/auth/register",
        json={
            "name": "Upload Seller",
            "phone": "+91 98123 99999",
            "email": "upload.seller@example.com",
            "password": "Password@123",
            "role": "SELLER",
        },
    )
    res = await client.post(
        "/api/v1/uploads",
        headers={"Authorization": f"Bearer {seller.json()['access_token']}"},
        data={"purpose": "KYC_DOC"},
        files={"file": ("dl.jpg", b"\xff\xd8\xff\xe0test", "image/jpeg")},
    )
    assert res.status_code == 403


async def test_upload_rejects_spoofed_extension_and_oversized_files(
    client: AsyncClient, isolated_upload_dir: Path
) -> None:
    headers = await _register_driver_headers(client)

    # Plain text pretending to be JPEG
    fake = await client.post(
        "/api/v1/uploads",
        headers=headers,
        data={"purpose": "KYC_DOC"},
        files={"file": ("fake.jpg", b"not actually a jpeg", "image/jpeg")},
    )
    assert fake.status_code == 415
    assert fake.json()["error_code"] == "UNSUPPORTED_MEDIA_TYPE"

    # Empty file
    empty = await client.post(
        "/api/v1/uploads",
        headers=headers,
        data={"purpose": "POD_PHOTO"},
        files={"file": ("empty.png", b"", "image/png")},
    )
    assert empty.status_code == 400
    assert empty.json()["error_code"] == "EMPTY_FILE"

    # Over 5 MB
    too_big = b"\xff\xd8\xff" + (b"x" * (5 * 1024 * 1024))
    oversized = await client.post(
        "/api/v1/uploads",
        headers=headers,
        data={"purpose": "POD_PHOTO"},
        files={"file": ("big.jpg", too_big, "image/jpeg")},
    )
    assert oversized.status_code == 413
    assert oversized.json()["error_code"] == "FILE_TOO_LARGE"


async def test_openapi_exposes_uploads_endpoint(client: AsyncClient) -> None:
    res = await client.get("/openapi.json")
    assert "/api/v1/uploads" in res.json()["paths"]
    assert "post" in res.json()["paths"]["/api/v1/uploads"]
