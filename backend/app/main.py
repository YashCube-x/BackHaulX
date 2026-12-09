"""BackHaulX FastAPI application entry point."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.api.v1.router import api_v1_router
from app.api.v1.ws import router as ws_router
from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.services.uploads import resolve_stored_file


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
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
    async def get_uploaded_file(prefix: str, filename: str) -> FileResponse:
        return FileResponse(resolve_stored_file(prefix, filename))

    return app


app = create_app()
