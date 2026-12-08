import asyncio
import structlog
from app.workers.celery_app import celery_app
from app.database import AsyncSessionLocal
from app.models.tenant import Tenant
from sqlalchemy import select

log = structlog.get_logger()


def _run(coro):
    """Run an async coroutine from a sync Celery task."""
    return asyncio.get_event_loop().run_until_complete(coro)


@celery_app.task(name="app.workers.tasks.generate_all_weekly_reports", bind=True, max_retries=3)
def generate_all_weekly_reports(self):
    async def _inner():
        from app.services.analytics_service import AnalyticsService
        svc = AnalyticsService()
        async with AsyncSessionLocal() as db:
            result = await db.execute(select(Tenant.id).where(Tenant.is_active == True))  # noqa: E712
            tenant_ids = [row[0] for row in result.all()]
        # D-08: a fresh session per tenant, so one failure can't break the rest of the loop
        for tenant_id in tenant_ids:
            async with AsyncSessionLocal() as db:
                try:
                    await svc.generate_weekly_summary(str(tenant_id), db)
                except Exception as e:
                    await db.rollback()
                    log.error("Failed to generate weekly report", tenant_id=str(tenant_id), error=str(e))

    try:
        _run(_inner())
    except Exception as exc:
        raise self.retry(exc=exc, countdown=300)


@celery_app.task(name="app.workers.tasks.check_sla_breaches")
def check_sla_breaches():
    """
    W-02 SLA policy: a ticket still awaiting a first agent response (OPEN / AI_DRAFTED,
    no AGENT message) longer than the tenant's max_response_time_hours is flagged once
    with an EscalationLog (reason "sla_breach: ...") and, when the tenant has
    auto_escalate_enabled, moved to ESCALATED. Scheduled every 15 min by celery beat.
    """
    async def _inner():
        from datetime import datetime, timedelta, timezone
        from sqlalchemy import exists, update
        from app.models.ticket import Ticket, TicketStatus
        from app.models.message import Message, MessageSender
        from app.models.escalation import EscalationLog
        from app.core.websocket import manager
        from app.services.tenant_policy import load_tenant_policy

        now = datetime.now(timezone.utc)
        total = 0
        async with AsyncSessionLocal() as db:
            result = await db.execute(select(Tenant.id).where(Tenant.is_active == True))  # noqa: E712
            tenant_ids = [row[0] for row in result.all()]
            for tenant_id in tenant_ids:
                try:
                    policy = await load_tenant_policy(db, tenant_id)
                    hours = policy.max_response_time_hours
                    cutoff = now - timedelta(hours=hours)
                    has_agent_reply = exists().where(
                        Message.ticket_id == Ticket.id, Message.sender == MessageSender.AGENT
                    )
                    already_flagged = exists().where(
                        EscalationLog.ticket_id == Ticket.id, EscalationLog.reason.like("sla_breach%")
                    )
                    tickets = (await db.execute(
                        select(Ticket).where(
                            Ticket.tenant_id == tenant_id,
                            Ticket.status.in_([TicketStatus.OPEN, TicketStatus.AI_DRAFTED]),
                            Ticket.created_at < cutoff,
                            ~has_agent_reply,
                            ~already_flagged,
                        ).limit(500)
                    )).scalars().all()
                    if not tickets:
                        continue

                    events = []
                    for t in tickets:
                        db.add(EscalationLog(
                            tenant_id=tenant_id,
                            ticket_id=t.id,
                            frustration_score=t.frustration_score or 0.0,
                            reason=f"sla_breach: no agent response within {hours}h",
                        ))
                        escalated = False
                        if policy.auto_escalate_enabled:
                            # W-09: only escalate if it is still awaiting a first response
                            changed = await db.execute(
                                update(Ticket)
                                .where(
                                    Ticket.id == t.id,
                                    Ticket.status.in_([TicketStatus.OPEN, TicketStatus.AI_DRAFTED]),
                                )
                                .values(status=TicketStatus.ESCALATED)
                                .execution_options(synchronize_session=False)
                            )
                            escalated = bool(changed.rowcount)
                        events.append((str(t.id), escalated))
                    await db.commit()
                    total += len(events)

                    for ticket_id, escalated in events:
                        await manager.broadcast(tenant_id, "ticket.sla_breached", {
                            "ticket_id": ticket_id, "max_response_time_hours": hours,
                        })
                        if escalated:
                            await manager.broadcast(tenant_id, "ticket.escalated", {"ticket_id": ticket_id})
                except Exception as e:
                    await db.rollback()
                    log.error("SLA check failed", tenant_id=str(tenant_id), error=str(e))
        if total:
            log.warning("SLA breaches flagged", count=total)

    _run(_inner())


@celery_app.task(name="app.workers.tasks.reset_monthly_usage")
def reset_monthly_usage():
    """D-02: plans are "tickets per month" — reset usage counters on the 1st (UTC)."""
    async def _inner():
        from sqlalchemy import update
        from app.models.subscription import Subscription
        async with AsyncSessionLocal() as db:
            await db.execute(update(Subscription).values(tickets_used=0, ai_tokens_used=0))
            await db.commit()
        log.info("Monthly usage counters reset")

    _run(_inner())


@celery_app.task(name="app.workers.tasks.poll_imap_inbox", bind=True, max_retries=2)
def poll_imap_inbox(self):
    """Poll IMAP inbox and convert new emails into tickets."""
    log.info("Polling IMAP inbox…")
    # TODO: implement IMAP polling with imaplib2
    # For each new email:
    #   1. Parse sender, subject, body
    #   2. Find or create customer by email
    #   3. Create ticket on EMAIL channel
    #   4. Trigger AI draft
    pass


@celery_app.task(name="app.workers.tasks.retry_failed_webhook")
def retry_failed_webhook(crm: str, payload: dict, tenant_id: str):
    """Retry a failed CRM webhook processing."""
    async def _inner():
        from app.services.crm_service import CRMService
        import uuid
        svc = CRMService()
        async with AsyncSessionLocal() as db:
            await svc.process_event(crm, payload, uuid.UUID(tenant_id), db)
    _run(_inner())
