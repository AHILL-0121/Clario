"""
Per-tenant policy loader (W-02).

Reads TenantSettings for a tenant and falls back to global defaults when the
tenant has never saved its policies.
"""

import uuid
from dataclasses import dataclass
from typing import Optional, Union

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.tenant_settings import TenantSettings


@dataclass
class TenantPolicy:
    escalation_threshold: float
    auto_draft_enabled: bool
    auto_escalate_enabled: bool
    max_response_time_hours: int
    welcome_message: Optional[str]


def default_policy() -> TenantPolicy:
    return TenantPolicy(
        escalation_threshold=settings.ESCALATION_THRESHOLD,
        auto_draft_enabled=True,
        auto_escalate_enabled=True,
        max_response_time_hours=24,
        welcome_message=None,
    )


async def load_tenant_policy(db: AsyncSession, tenant_id: Union[str, uuid.UUID]) -> TenantPolicy:
    tid = tenant_id if isinstance(tenant_id, uuid.UUID) else uuid.UUID(str(tenant_id))
    result = await db.execute(select(TenantSettings).where(TenantSettings.tenant_id == tid))
    row = result.scalar_one_or_none()
    policy = default_policy()
    if row is None:
        return policy
    if row.escalation_threshold is not None:
        policy.escalation_threshold = float(row.escalation_threshold)
    if row.auto_draft_enabled is not None:
        policy.auto_draft_enabled = bool(row.auto_draft_enabled)
    if row.auto_escalate_enabled is not None:
        policy.auto_escalate_enabled = bool(row.auto_escalate_enabled)
    if row.max_response_time_hours:
        policy.max_response_time_hours = int(row.max_response_time_hours)
    welcome = (row.welcome_message or "").strip()
    policy.welcome_message = welcome or None
    return policy
