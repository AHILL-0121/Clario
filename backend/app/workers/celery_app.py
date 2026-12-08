from celery import Celery
from celery.schedules import crontab
from app.config import settings

celery_app = Celery(
    "ai_support",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
    include=["app.workers.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    beat_schedule={
        # Generate weekly reports every Monday at 07:00 UTC
        "weekly-report": {
            "task": "app.workers.tasks.generate_all_weekly_reports",
            "schedule": crontab(hour=7, minute=0, day_of_week=1),
        },
        # Flag / escalate tickets that breached the tenant's SLA (W-02)
        "sla-check": {
            "task": "app.workers.tasks.check_sla_breaches",
            "schedule": crontab(minute="*/15"),
        },
        # Reset monthly ticket usage on the 1st of each month at 00:05 UTC (D-02)
        "monthly-usage-reset": {
            "task": "app.workers.tasks.reset_monthly_usage",
            "schedule": crontab(minute=5, hour=0, day_of_month=1),
        },
        # Process IMAP email inbox every 5 minutes
        "imap-poll": {
            "task": "app.workers.tasks.poll_imap_inbox",
            "schedule": crontab(minute="*/5"),
        },
    },
)
