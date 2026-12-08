"""
Analytics Service – aggregates weekly metrics and generates AI executive summary.
"""

import uuid
from datetime import datetime, timedelta, date
from typing import Optional, Union
import structlog
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, exists
from app.models.ticket import Ticket, TicketStatus
from app.models.message import Message, MessageSender
from app.models.escalation import EscalationLog
from app.models.ai_log import AILog
from app.models.analytics import WeeklyMetric
from app.services.ai_service import AIService

log = structlog.get_logger()
_ai = AIService()

BI_PROMPT = """You are a business intelligence analyst generating an executive summary for an MSME owner.

Metrics for the week starting {week_start}:
- Total tickets: {total_tickets}
- Resolved: {resolved_tickets}
- Escalations: {escalations}
- Automation rate: {automation_rate:.1f}%
- Average sentiment: {avg_sentiment:.2f} (range -1 to 1)
- Churn risk score: {churn_risk:.2f}

Write a concise 3-paragraph executive summary covering:
1. Support performance overview
2. Key concerns and escalation trends
3. Actionable recommendations for next week

Keep it professional and under 200 words."""


async def compute_automation_rate(
    db: AsyncSession,
    tenant_id: Union[str, uuid.UUID],
    start: Optional[date] = None,
    end: Optional[date] = None,
) -> dict:
    """
    D-04: single definition of "automation rate" used everywhere.
    automated = resolved (CLOSED) tickets with no AGENT message; rate = automated / resolved
    (0..1, 0 when nothing is resolved). Optional window filters on Ticket.created_at.
    """
    tid = tenant_id if isinstance(tenant_id, uuid.UUID) else uuid.UUID(str(tenant_id))
    conds = [Ticket.tenant_id == tid, Ticket.status == TicketStatus.CLOSED]
    if start is not None:
        conds.append(Ticket.created_at >= start)
    if end is not None:
        conds.append(Ticket.created_at < end)
    has_agent_reply = exists().where(
        Message.ticket_id == Ticket.id,
        Message.sender == MessageSender.AGENT,
    )
    resolved = (await db.execute(select(func.count(Ticket.id)).where(*conds))).scalar() or 0
    automated = (await db.execute(
        select(func.count(Ticket.id)).where(*conds, ~has_agent_reply)
    )).scalar() or 0
    rate = (automated / resolved) if resolved else 0.0
    return {"rate": rate, "resolved": resolved, "automated": automated}


class AnalyticsService:
    async def generate_weekly_summary(self, tenant_id: str, db: AsyncSession) -> dict:
        tid = uuid.UUID(tenant_id)
        week_start = date.today() - timedelta(days=date.today().weekday() + 7)
        week_end = week_start + timedelta(days=7)

        # Aggregate tickets
        total_res = await db.execute(
            select(func.count()).where(
                Ticket.tenant_id == tid,
                Ticket.created_at >= week_start,
                Ticket.created_at < week_end,
            )
        )
        total = total_res.scalar() or 0

        resolved_res = await db.execute(
            select(func.count()).where(
                Ticket.tenant_id == tid,
                Ticket.status == TicketStatus.CLOSED,
                Ticket.created_at >= week_start,
                Ticket.created_at < week_end,
            )
        )
        resolved = resolved_res.scalar() or 0

        esc_res = await db.execute(
            select(func.count()).where(
                EscalationLog.tenant_id == tid,
                EscalationLog.created_at >= week_start,
                EscalationLog.created_at < week_end,
            )
        )
        escalations = esc_res.scalar() or 0

        # Automation rate (D-04 shared definition); stored as a percentage in WeeklyMetric
        auto = await compute_automation_rate(db, tid, week_start, week_end)
        automation_rate = auto["rate"] * 100

        # Avg sentiment
        sent_res = await db.execute(
            select(func.avg(AILog.sentiment)).where(
                AILog.tenant_id == tid,
                AILog.created_at >= week_start,
                AILog.created_at < week_end,
            )
        )
        avg_sentiment = sent_res.scalar() or 0.0

        # Churn risk (heuristic: escalation rate * 2 + negative sentiment * 0.5)
        esc_rate = escalations / max(total, 1)
        sentiment_neg = max(0.0, -avg_sentiment)
        churn_risk = min(1.0, esc_rate * 2 + sentiment_neg * 0.5)

        # Generate AI summary (D-03: never fail the report because Ollama is down)
        try:
            ai_summary = await _ai._call_ollama(
                BI_PROMPT.format(
                    week_start=str(week_start),
                    total_tickets=total,
                    resolved_tickets=resolved,
                    escalations=escalations,
                    automation_rate=automation_rate,
                    avg_sentiment=avg_sentiment,
                    churn_risk=churn_risk,
                )
            )
        except Exception as e:
            log.warning("AI summary unavailable, using plain summary", tenant_id=tenant_id, error=str(e))
            ai_summary = (
                f"AI summary unavailable. Week of {week_start}: {total} tickets, {resolved} resolved, "
                f"{escalations} escalations, automation rate {automation_rate:.1f}%, "
                f"average sentiment {float(avg_sentiment):.2f}, churn risk {churn_risk:.2f}."
            )

        values = dict(
            total_tickets=total,
            resolved_tickets=resolved,
            escalations=escalations,
            automation_rate=automation_rate,
            avg_sentiment=float(avg_sentiment),
            churn_risk_score=churn_risk,
            ai_summary=ai_summary,
            raw_metrics={
                "automated_resolved": auto["automated"],
                "resolved": auto["resolved"],
                "esc_rate": esc_rate,
            },
        )
        # D-03: one row per (tenant_id, week_start); update it if it already exists
        existing_res = await db.execute(
            select(WeeklyMetric)
            .where(WeeklyMetric.tenant_id == tid, WeeklyMetric.week_start == week_start)
            .order_by(WeeklyMetric.created_at.desc())
        )
        metric = existing_res.scalars().first()
        if metric is None:
            metric = WeeklyMetric(tenant_id=tid, week_start=week_start, **values)
            db.add(metric)
        else:
            for field, val in values.items():
                setattr(metric, field, val)
        await db.commit()
        await db.refresh(metric)
        log.info("Weekly summary generated", tenant_id=tenant_id, week=str(week_start))
        return {
            "week_start": str(week_start),
            "total_tickets": total,
            "resolved_tickets": resolved,
            "escalations": escalations,
            "automation_rate": automation_rate,
            "avg_sentiment": avg_sentiment,
            "churn_risk_score": churn_risk,
            "ai_summary": ai_summary,
        }
