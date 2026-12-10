"""Application configuration loaded from environment variables."""

from functools import lru_cache
from typing import Annotated

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

_DEV_JWT_SECRET = "backhaulx-dev-secret-change-in-production-32bytes"
_DEV_BOT_SECRET = "backhaulx-bot-webhook-dev-secret"
_DEV_PAYMENT_SECRET = "backhaulx-razorpayx-dev-secret"


class Settings(BaseSettings):
    """Runtime settings for BackHaulX backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "BackHaulX API"
    environment: str = "development"
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/backhaulx"
    jwt_secret: str = _DEV_JWT_SECRET
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 7
    upload_dir: str = "./uploads"
    max_upload_bytes: int = 5 * 1024 * 1024
    storage_backend: str = "local"
    s3_bucket: str = ""
    s3_region: str = "auto"
    s3_endpoint_url: str = ""
    s3_access_key_id: str = ""
    s3_secret_access_key: str = ""
    s3_presign_ttl_seconds: int = 3600
    upload_url_ttl_seconds: int = 3600
    gst_rate_pct: float = 18.0
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = ""
    celery_result_backend: str = ""
    celery_task_always_eager: bool = False
    expiration_sweep_interval_seconds: int = 300
    proactive_match_interval_seconds: int = 180
    osrm_base_url: str = "https://router.project-osrm.org"
    osrm_timeout_seconds: float = 5.0
    geofence_radius_meters: float = 500.0
    enforce_geofence: bool = False
    require_redis_in_production: bool = True
    bot_webhook_secret: str = _DEV_BOT_SECRET
    payment_webhook_secret: str = _DEV_PAYMENT_SECRET
    frontend_base_url: str = "http://localhost:3000"
    notification_provider: str = "test"
    notification_live_enabled: bool = False
    notification_rate_limit_per_hour: int = 10
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_from_number: str = ""
    meta_whatsapp_token: str = ""
    meta_phone_number_id: str = ""
    cors_origins: Annotated[list[str], NoDecode] = [
        "http://localhost:3000",
        "http://localhost:3100",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3100",
    ]

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: str | list[str]) -> list[str]:
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @model_validator(mode="after")
    def validate_production_secrets(self) -> "Settings":
        if self.environment.strip().lower() == "production":
            if self.jwt_secret == _DEV_JWT_SECRET or len(self.jwt_secret) < 32:
                raise ValueError(
                    "JWT_SECRET must be at least 32 characters and not the dev default in production."
                )
            if self.bot_webhook_secret == _DEV_BOT_SECRET:
                raise ValueError("BOT_WEBHOOK_SECRET must be overridden in production.")
            if self.payment_webhook_secret == _DEV_PAYMENT_SECRET:
                raise ValueError("PAYMENT_WEBHOOK_SECRET must be overridden in production.")
            if self.require_redis_in_production and not self.redis_url.strip():
                raise ValueError("REDIS_URL must be configured in production.")
        return self

    @property
    def effective_celery_broker_url(self) -> str:
        """Resolve Celery broker URL, defaulting to in-memory transport in test/eager mode."""
        if self.celery_broker_url.strip():
            return self.celery_broker_url.strip()
        if self.celery_task_always_eager or self.environment.strip().lower() == "test":
            return "memory://"
        return self.redis_url

    @property
    def effective_celery_result_backend(self) -> str:
        """Resolve Celery result backend URL, defaulting to in-memory cache in test/eager mode."""
        if self.celery_result_backend.strip():
            return self.celery_result_backend.strip()
        if self.celery_task_always_eager or self.environment.strip().lower() == "test":
            return "cache+memory://"
        return self.redis_url


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
