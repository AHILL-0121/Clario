"""
Central subscription quota checks (D-02).

- Tickets: every ticket-creation path calls consume_ticket_quota(), which atomically
  increments tickets_used only while it is below ticket_limit (402 otherwise).
- Agents: create_team_member calls check_agent_quota() before creating, then
  sync_agents_used() keeps Subscription.agents_used equal to the active seat count.
- tickets_used is reset monthly by the Celery task reset_monthly_usage.

A tenant without a Subscription row is not limited (matches previous behaviour).
"""

import uuid
from typing import Union

from fastapi import HTTPException
from sqlalchemy import select, update, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.subscription import Subscription
from app.models.user import User, UserRole

# Roles that occupy a paid seat (the ones created via the team endpoints)
SEAT_ROLES = (UserRole.AGENT, UserRole.MANAGER)

TenantId = Union[str, uuid.UUID]


def _tid(tenant_id: TenantId) -> uuid.UUID:
    return tenant_id if isinstance(tenant_id, uuid.UUID) else uuid.UUID(str(tenant_id))


async def consume_ticket_quota(db: AsyncSession, tenant_id: TenantId) -> None:
    """Atomically count one ticket against the plan, or raise 402 when the limit is reached."""
    tid = _tid(tenant_id)
    result = await db.execute(
        update(Subscription)
        .where(Subscription.tenant_id == tid, Subscription.tickets_used < Subscription.ticket_limit)
        .values(tickets_used=Subscription.tickets_used + 1)
        .returning(Subscription.id)
    )
    if result.first() is not None:
        return
    exists = await db.execute(select(Subscription.id).where(Subscription.tenant_id == tid))
    if exists.scalar_one_or_none() is None:
        return  # no subscription row -> unlimited
    raise HTTPException(status_code=402, detail="Ticket limit reached for your subscription plan")


async def count_seats(db: AsyncSession, tenant_id: TenantId) -> int:
    res = await db.execute(
        select(func.count(User.id)).where(
            User.tenant_id == _tid(tenant_id),
            User.role.in_(SEAT_ROLES),
            User.is_active == True,  # noqa: E712
        )
    )
    return int(res.scalar() or 0)


async def check_agent_quota(db: AsyncSession, tenant_id: TenantId) -> None:
    """Raise 402 if adding one more seat would exceed agent_limit."""
    sub = (await db.execute(
        select(Subscription.agent_limit).where(Subscription.tenant_id == _tid(tenant_id))
    )).scalar_one_or_none()
    if sub is None:
        return
    if await count_seats(db, tenant_id) >= sub:
        raise HTTPException(status_code=402, detail="Agent limit reached for your subscription plan")


async def sync_agents_used(db: AsyncSession, tenant_id: TenantId) -> None:
    """Write the current active seat count into Subscription.agents_used (caller commits)."""
    seats = await count_seats(db, tenant_id)
    await db.execute(
        update(Subscription).where(Subscription.tenant_id == _tid(tenant_id)).values(agents_used=seats)
    )
