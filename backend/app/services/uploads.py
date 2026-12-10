"""File upload validation (magic bytes + size limit) and local storage."""

from enum import StrEnum
import hashlib
import hmac
from pathlib import Path
import re
import time
from urllib.parse import urlencode
from uuid import uuid4

from fastapi import UploadFile

from app.core.config import get_settings
from app.core.errors import AppError


class UploadPurpose(StrEnum):
    """Allowed upload purposes defined in API_CONTRACTS.md section A2."""

    KYC_DOC = "KYC_DOC"
    POD_PHOTO = "POD_PHOTO"


_MAGIC_SIGNATURES: tuple[tuple[bytes, str, str], ...] = (
    (b"\xff\xd8\xff", ".jpg", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", ".png", "image/png"),
    (b"%PDF-", ".pdf", "application/pdf"),
)

_SAFE_FILENAME_RE = re.compile(r"^[a-f0-9]{32}\.(jpg|png|pdf)$")


def detect_allowed_extension(data: bytes) -> str | None:
    """Inspect magic bytes and return safe extension (.jpg/.png/.pdf) or None."""
    for signature, ext, _ in _MAGIC_SIGNATURES:
        if data.startswith(signature):
            return ext
    return None


async def store_uploaded_file(file: UploadFile, purpose: UploadPurpose) -> str:
    """Validate size + magic bytes, save with random UUID filename, and return URL."""
    settings = get_settings()
    max_bytes = settings.max_upload_bytes

    # Read up to max_bytes + 1 so oversized payloads fail without unbounded memory use.
    content = await file.read(max_bytes + 1)
    if len(content) == 0:
        raise AppError(400, "EMPTY_FILE", "Uploaded file cannot be empty.")
    if len(content) > max_bytes:
        raise AppError(
            413,
            "FILE_TOO_LARGE",
            "File exceeds the 5 MB upload limit.",
            {"max_bytes": max_bytes},
        )

    ext = detect_allowed_extension(content)
    if ext is None:
        raise AppError(
            415,
            "UNSUPPORTED_MEDIA_TYPE",
            "Only valid JPEG, PNG, and PDF files are allowed.",
        )

    prefix = "kyc" if purpose == UploadPurpose.KYC_DOC else "pod"
    filename = f"{uuid4().hex}{ext}"
    target_dir = Path(settings.upload_dir) / prefix
    target_dir.mkdir(parents=True, exist_ok=True)
    (target_dir / filename).write_bytes(content)

    return f"/uploads/{prefix}/{filename}"


def resolve_stored_file(prefix: str, filename: str) -> Path:
    """Safely resolve a stored upload path for reading."""
    if prefix not in {"kyc", "pod"} or not _SAFE_FILENAME_RE.match(filename):
        raise AppError(404, "FILE_NOT_FOUND", "Uploaded file not found.")

    path = Path(get_settings().upload_dir) / prefix / filename
    if not path.is_file():
        raise AppError(404, "FILE_NOT_FOUND", "Uploaded file not found.")
    return path


def _upload_sig_digest(prefix: str, filename: str, exp: int) -> str:
    secret = get_settings().jwt_secret.encode("utf-8")
    msg = f"{prefix}/{filename}:{exp}".encode("utf-8")
    return hmac.new(secret, msg, hashlib.sha256).hexdigest()


def sign_upload_url(url: str | None, expires_seconds: int | None = None) -> str | None:
    """Attach HMAC expiry signature to a local /uploads/{prefix}/{filename} URL."""
    if not url or not url.startswith("/uploads/"):
        return url
    parts = url.split("?")[0].removeprefix("/uploads/").split("/")
    if len(parts) != 2:
        return url
    prefix, filename = parts
    if prefix not in {"kyc", "pod"} or not _SAFE_FILENAME_RE.match(filename):
        return url
    ttl = expires_seconds or get_settings().upload_url_ttl_seconds
    exp = int(time.time()) + max(60, ttl)
    sig = _upload_sig_digest(prefix, filename, exp)
    return f"/uploads/{prefix}/{filename}?{urlencode({'exp': exp, 'sig': sig})}"


def verify_upload_signature(prefix: str, filename: str, exp: int | None, sig: str | None) -> bool:
    """Verify HMAC signature and expiry for a signed /uploads/... link."""
    if exp is None or not sig or exp < int(time.time()):
        return False
    expected = _upload_sig_digest(prefix, filename, exp)
    return hmac.compare_digest(sig.strip(), expected)
