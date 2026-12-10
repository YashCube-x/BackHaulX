"""Celery worker & Beat scheduler configuration (SURYANSH-01 / #57)."""

from celery import Celery

from app.core.config import get_settings


def create_celery_app() -> Celery:
    """Create and configure Celery app with Redis broker and periodic Beat schedule."""
    settings = get_settings()
    is_eager = settings.celery_task_always_eager or settings.environment.strip().lower() == "test"

    app = Celery(
        "backhaulx",
        broker=settings.effective_celery_broker_url,
        backend=settings.effective_celery_result_backend,
        include=["app.tasks"],
    )
    app.conf.update(
        task_serializer="json",
        result_serializer="json",
        accept_content=["json"],
        timezone="UTC",
        enable_utc=True,
        task_acks_late=True,
        task_reject_on_worker_lost=True,
        worker_prefetch_multiplier=1,
        broker_connection_retry_on_startup=True,
        task_always_eager=is_eager,
        task_eager_propagates=is_eager,
        beat_schedule={
            "expire-stale-consignments": {
                "task": "backhaulx.tasks.expire_stale_consignments",
                "schedule": float(max(30, settings.expiration_sweep_interval_seconds)),
            },
            "proactive-corridor-matching": {
                "task": "backhaulx.tasks.proactive_corridor_match",
                "schedule": float(max(30, settings.proactive_match_interval_seconds)),
            },
        },
    )
    return app


celery_app = create_celery_app()
