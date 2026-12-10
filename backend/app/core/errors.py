"""Standardized error responses matching API_CONTRACTS.md section 5."""

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.config import get_settings


class AppError(Exception):
    """Domain/HTTP error rendered in standard BackHaulX JSON envelope."""

    def __init__(
        self,
        status_code: int,
        error_code: str,
        message: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.error_code = error_code
        self.message = message
        self.details = details or {}


def error_payload(
    error_code: str,
    message: str,
    details: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Build standard error JSON body."""
    return {
        "error_code": error_code,
        "message": message,
        "details": details or {},
    }


def _cors_headers_for_request(request: Request) -> dict[str, str]:
    """Build CORS headers for responses emitted outside CORSMiddleware (e.g. HTTP 500)."""
    origin = request.headers.get("origin")
    if not origin:
        return {}
    allowed = get_settings().cors_origins
    if "*" in allowed or origin in allowed:
        return {
            "Access-Control-Allow-Origin": origin if origin in allowed else "*",
            "Access-Control-Allow-Credentials": "true",
            "Vary": "Origin",
        }
    return {}


def register_exception_handlers(app: FastAPI) -> None:
    """Attach global exception handlers so every 4xx/5xx uses standard format."""

    @app.exception_handler(AppError)
    async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=error_payload(exc.error_code, exc.message, exc.details),
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _: Request, exc: RequestValidationError
    ) -> JSONResponse:
        first = exc.errors()[0] if exc.errors() else {}
        loc = ".".join(str(part) for part in first.get("loc", []) if part != "body")
        msg = first.get("msg", "Invalid request payload.")
        human = f"{loc}: {msg}" if loc else msg
        return JSONResponse(
            status_code=422,
            content=error_payload(
                "VALIDATION_ERROR",
                human,
                {"errors": exc.errors()},
            ),
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(
        request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        headers = _cors_headers_for_request(request)
        if isinstance(exc.detail, dict) and "error_code" in exc.detail:
            return JSONResponse(
                status_code=exc.status_code,
                content=exc.detail,
                headers=headers,
            )
        message = str(exc.detail) if exc.detail else "Request failed."
        return JSONResponse(
            status_code=exc.status_code,
            content=error_payload(f"HTTP_{exc.status_code}", message),
            headers=headers,
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=500,
            content=error_payload(
                "INTERNAL_SERVER_ERROR",
                "An unexpected server error occurred. Please try again.",
                {"type": type(exc).__name__},
            ),
            headers=_cors_headers_for_request(request),
        )
