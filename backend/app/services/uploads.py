"""File upload validation (magic bytes + size limit) with pluggable local / S3-R2 storage."""

from datetime import datetime, timezone
from enum import StrEnum
import hashlib
import hmac
from pathlib import Path
import re
import time
from urllib.parse import quote, urlencode, urlparse
from uuid import uuid4

from fastapi import UploadFile
import httpx

from app.core.config import Settings, get_settings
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
_s3_transport: httpx.AsyncBaseTransport | None = None


def set_s3_test_transport(transport: httpx.AsyncBaseTransport | None) -> None:
    """Inject a mock HTTPX transport for offline S3/R2 tests."""
    global _s3_transport
    _s3_transport = transport


def detect_allowed_extension(data: bytes) -> str | None:
    """Inspect magic bytes and return safe extension (.jpg/.png/.pdf) or None."""
    for signature, ext, _ in _MAGIC_SIGNATURES:
        if data.startswith(signature):
            return ext
    return None


def _detect_content_type(ext: str) -> str:
    for _, known_ext, mime in _MAGIC_SIGNATURES:
        if known_ext == ext:
            return mime
    return "application/octet-stream"


def _hmac_sha256(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _sigv4_signing_key(secret: str, date_stamp: str, region: str, service: str = "s3") -> bytes:
    k_date = _hmac_sha256(("AWS4" + secret).encode("utf-8"), date_stamp)
    k_region = _hmac_sha256(k_date, region)
    k_service = _hmac_sha256(k_region, service)
    return _hmac_sha256(k_service, "aws4_request")


def _validate_s3_settings(settings: Settings) -> None:
    missing = [
        name
        for name, val in (
            ("s3_bucket", settings.s3_bucket),
            ("s3_endpoint_url", settings.s3_endpoint_url),
            ("s3_access_key_id", settings.s3_access_key_id),
            ("s3_secret_access_key", settings.s3_secret_access_key),
        )
        if not val.strip()
    ]
    if missing:
        raise AppError(
            500,
            "STORAGE_CONFIG_ERROR",
            f"S3/R2 storage backend requires configuration for: {', '.join(missing)}.",
        )


def _s3_object_path(settings: Settings, key: str) -> tuple[str, str, str]:
    parsed = urlparse(settings.s3_endpoint_url.strip().rstrip("/"))
    scheme = parsed.scheme or "https"
    host = parsed.netloc
    base_path = parsed.path.rstrip("/")
    canonical_uri = f"{base_path}/{quote(settings.s3_bucket.strip(), safe='')}/{quote(key.lstrip('/'), safe='/')}"
    return scheme, host, canonical_uri


def build_s3_presigned_get_url(
    key: str,
    *,
    settings: Settings | None = None,
    expires_seconds: int | None = None,
    now: datetime | None = None,
) -> str:
    """Generate an AWS SigV4 presigned GET URL for S3 or Cloudflare R2."""
    cfg = settings or get_settings()
    _validate_s3_settings(cfg)
    ttl = max(60, min(604800, expires_seconds or cfg.s3_presign_ttl_seconds))
    ts = now or datetime.now(timezone.utc)
    amz_date = ts.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = ts.strftime("%Y%m%d")
    region = cfg.s3_region.strip() or "auto"
    scheme, host, canonical_uri = _s3_object_path(cfg, key)
    credential_scope = f"{date_stamp}/{region}/s3/aws4_request"

    query_params = [
        ("X-Amz-Algorithm", "AWS4-HMAC-SHA256"),
        ("X-Amz-Credential", f"{cfg.s3_access_key_id.strip()}/{credential_scope}"),
        ("X-Amz-Date", amz_date),
        ("X-Amz-Expires", str(ttl)),
        ("X-Amz-SignedHeaders", "host"),
    ]
    canonical_qs = urlencode(sorted(query_params))
    canonical_req = "\n".join(
        [
            "GET",
            canonical_uri,
            canonical_qs,
            f"host:{host}\n",
            "host",
            "UNSIGNED-PAYLOAD",
        ]
    )
    string_to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            credential_scope,
            hashlib.sha256(canonical_req.encode("utf-8")).hexdigest(),
        ]
    )
    signing_key = _sigv4_signing_key(cfg.s3_secret_access_key.strip(), date_stamp, region)
    signature = hmac.new(signing_key, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{scheme}://{host}{canonical_uri}?{canonical_qs}&X-Amz-Signature={signature}"


async def _put_s3_object(
    key: str,
    content: bytes,
    content_type: str,
    *,
    settings: Settings,
    now: datetime | None = None,
) -> None:
    _validate_s3_settings(settings)
    ts = now or datetime.now(timezone.utc)
    amz_date = ts.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = ts.strftime("%Y%m%d")
    region = settings.s3_region.strip() or "auto"
    scheme, host, canonical_uri = _s3_object_path(settings, key)
    payload_hash = hashlib.sha256(content).hexdigest()
    credential_scope = f"{date_stamp}/{region}/s3/aws4_request"

    headers = {
        "host": host,
        "content-type": content_type,
        "x-amz-content-sha256": payload_hash,
        "x-amz-date": amz_date,
    }
    signed_headers = ";".join(sorted(headers))
    canonical_headers = "".join(f"{k}:{headers[k]}\n" for k in sorted(headers))
    canonical_req = "\n".join(
        [
            "PUT",
            canonical_uri,
            "",
            canonical_headers,
            signed_headers,
            payload_hash,
        ]
    )
    string_to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            credential_scope,
            hashlib.sha256(canonical_req.encode("utf-8")).hexdigest(),
        ]
    )
    signing_key = _sigv4_signing_key(settings.s3_secret_access_key.strip(), date_stamp, region)
    signature = hmac.new(signing_key, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()
    auth_header = (
        f"AWS4-HMAC-SHA256 Credential={settings.s3_access_key_id.strip()}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )

    url = f"{scheme}://{host}{canonical_uri}"
    req_headers = {
        "Content-Type": content_type,
        "x-amz-content-sha256": payload_hash,
        "x-amz-date": amz_date,
        "Authorization": auth_header,
    }
    async with httpx.AsyncClient(timeout=10.0, transport=_s3_transport) as client:
        resp = await client.put(url, content=content, headers=req_headers)
    if resp.status_code not in {200, 201, 204}:
        raise AppError(
            502,
            "STORAGE_UPLOAD_FAILED",
            f"Object storage upload failed with status {resp.status_code}.",
        )


def sign_stored_url(url: str | None, expires_seconds: int | None = None) -> str | None:
    """Return a presigned GET URL for s3:// keys, or passthrough local /uploads/... paths."""
    if not url:
        return url
    if url.startswith("s3://"):
        parts = url.removeprefix("s3://").split("/", 1)
        if len(parts) == 2 and parts[1]:
            return build_s3_presigned_get_url(parts[1], expires_seconds=expires_seconds)
    return url


async def store_uploaded_file(file: UploadFile, purpose: UploadPurpose) -> str:
    """Validate size + magic bytes, save to configured storage (local or S3/R2), and return URL."""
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
    backend = settings.storage_backend.strip().lower()

    if backend == "s3":
        key = f"{prefix}/{filename}"
        await _put_s3_object(
            key,
            content,
            _detect_content_type(ext),
            settings=settings,
        )
        return build_s3_presigned_get_url(key, settings=settings)

    if backend != "local":
        raise AppError(
            500,
            "STORAGE_CONFIG_ERROR",
            f"Unsupported STORAGE_BACKEND: {settings.storage_backend}",
        )

    target_dir = Path(settings.upload_dir) / prefix
    target_dir.mkdir(parents=True, exist_ok=True)
    (target_dir / filename).write_bytes(content)
    return f"/uploads/{prefix}/{filename}"


def resolve_stored_file(prefix: str, filename: str) -> Path:
    """Safely resolve a stored local upload path for reading."""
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
