"""
Role-based permission matrix for tenant ticket / customer operations (S-10).

Roles:
  SUPERVISOR = owner, tenant_admin, manager (+ platform admin)
  AGENT      = agent

Tickets
  read (list / get / messages)                 : all staff
  create ticket, reply (post message), upload  : all staff
  PATCH status -> WAITING_CUSTOMER/ESCALATED/CLOSED : all staff
  PATCH status -> OPEN / AI_DRAFTED            : supervisors only
  PATCH any status change on a CLOSED ticket   : supervisors only (reopen)
  PATCH assigned_agent_id                      : supervisors only
  PATCH ai_draft                               : all staff
Customers
  read (list / get)                            : all staff
  create                                       : supervisors only
AI
  /api/ai/ingest (add KB text)                 : supervisors only

Violations return 403.
"""

from typing import Mapping, Optional

from fastapi import Depends, HTTPException, status

from app.core.security import get_current_user
from app.models.ticket import TicketStatus
from app.models.user import User, UserRole

SUPERVISOR_ROLES = frozenset({UserRole.OWNER, UserRole.TENANT_ADMIN, UserRole.MANAGER, UserRole.ADMIN})
STAFF_ROLES = SUPERVISOR_ROLES | {UserRole.AGENT}
AGENT_SETTABLE_STATUSES = frozenset({TicketStatus.WAITING_CUSTOMER, TicketStatus.ESCALATED, TicketStatus.CLOSED})


def _role(role) -> Optional[UserRole]:
    if isinstance(role, UserRole):
        return role
    try:
        return UserRole(role)
    except ValueError:
        return None


def is_supervisor(role) -> bool:
    return _role(role) in SUPERVISOR_ROLES


def ticket_update_denial(role, current_status: TicketStatus, changes: Mapping) -> Optional[str]:
    """
    Return a human-readable reason if `role` may not apply `changes` (a TicketUpdate dump
    with exclude_unset=True) to a ticket currently in `current_status`; None if allowed.
    """
    r = _role(role)
    if r not in STAFF_ROLES:
        return "Not allowed"
    if r in SUPERVISOR_ROLES:
        return None

    # Agent
    if "assigned_agent_id" in changes:
        return "Only managers can reassign tickets"
    if "status" in changes and changes["status"] is not None:
        new_status = TicketStatus(changes["status"])
        if new_status != current_status:
            if current_status == TicketStatus.CLOSED:
                return "Only managers can reopen closed tickets"
            if new_status not in AGENT_SETTABLE_STATUSES:
                return "Agents can only set status to WAITING_CUSTOMER, ESCALATED or CLOSED"
    return None


def require_staff(current_user: User = Depends(get_current_user)) -> User:
    if _role(current_user.role) not in STAFF_ROLES:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Staff access required")
    return current_user


def require_supervisor(current_user: User = Depends(get_current_user)) -> User:
    if not is_supervisor(current_user.role):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Manager access required")
    return current_user
