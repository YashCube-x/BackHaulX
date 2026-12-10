"""BackHaulX FastAPI application entry point."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.security import HTTPAuthorizationCredentials

from app.api.v1.router import api_v1_router
from app.api.v1.ws import router as ws_router
from app.core.config import get_settings
from app.core.errors import AppError, register_exception_handlers
from app.core.security import (
    ACCESS_COOKIE_NAME,
    bearer_scheme,
    decode_access_token,
    is_token_revoked,
)
from app.services.geo import close_osrm_http_client
from app.services.realtime import realtime_hub
from app.services.uploads import resolve_stored_file, verify_upload_signature


@asynccontextmanager
async def _lifespan(_: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    if (
        settings.environment.strip().lower() == "production"
        and settings.require_redis_in_production
    ):
        if await realtime_hub.get_redis() is None:
            raise RuntimeError(
                "Redis must be reachable in production to share WebSocket rooms and token revocations."
            )
    await realtime_hub.start_pubsub_listener()
    try:
        yield
    finally:
        await realtime_hub.stop_pubsub_listener()
        await realtime_hub.reset_redis_cache()
        await close_osrm_http_client()


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        lifespan=_lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)
    app.include_router(api_v1_router)
    app.include_router(ws_router)

    @app.get("/health", tags=["Health"])
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/uploads/{prefix}/{filename}", tags=["Uploads"])
    async def get_uploaded_file(
        prefix: str,
        filename: str,
        request: Request,
        exp: int | None = Query(default=None),
        sig: str | None = Query(default=None),
        credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    ) -> FileResponse:
        raw_token = (
            credentials.credentials
            if credentials and credentials.credentials
            else request.cookies.get(ACCESS_COOKIE_NAME)
        )
        if raw_token:
            payload = decode_access_token(raw_token)
            if await is_token_revoked(payload.get("jti")):
                raise AppError(401, "TOKEN_REVOKED", "Your session was signed out.")
        elif not verify_upload_signature(prefix, filename, exp, sig):
            raise AppError(401, "UNAUTHORIZED", "Authentication or valid signed URL required.")
        return FileResponse(resolve_stored_file(prefix, filename))

    return app


app = create_app()
