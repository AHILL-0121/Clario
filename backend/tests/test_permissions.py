import uuid

import pytest

from app.core.permissions import is_supervisor, ticket_update_denial
from app.models.ticket import TicketStatus as S
from app.models.user import UserRole as R

SUPERVISORS = [R.OWNER, R.TENANT_ADMIN, R.MANAGER, R.ADMIN]


@pytest.mark.parametrize("role", SUPERVISORS)
def test_supervisors_can_do_everything(role):
    assert is_supervisor(role)
    assert ticket_update_denial(role, S.CLOSED, {"status": S.OPEN}) is None
    assert ticket_update_denial(role, S.OPEN, {"assigned_agent_id": uuid.uuid4()}) is None


@pytest.mark.parametrize("new_status", [S.WAITING_CUSTOMER, S.ESCALATED, S.CLOSED])
def test_agent_allowed_statuses(new_status):
    assert not is_supervisor(R.AGENT)
    assert ticket_update_denial(R.AGENT, S.OPEN, {"status": new_status}) is None


@pytest.mark.parametrize("new_status", [S.OPEN, S.AI_DRAFTED])
def test_agent_forbidden_statuses(new_status):
    assert ticket_update_denial(R.AGENT, S.WAITING_CUSTOMER, {"status": new_status})


def test_agent_cannot_reopen_or_reassign():
    assert "reopen" in ticket_update_denial(R.AGENT, S.CLOSED, {"status": S.ESCALATED})
    assert "reassign" in ticket_update_denial(R.AGENT, S.OPEN, {"assigned_agent_id": None})


def test_agent_noop_status_and_draft_edit_allowed():
    assert ticket_update_denial(R.AGENT, S.CLOSED, {"status": S.CLOSED}) is None
    assert ticket_update_denial(R.AGENT, S.OPEN, {"ai_draft": "text"}) is None
    assert ticket_update_denial("agent", S.OPEN, {"status": "CLOSED"}) is None


def test_unknown_role_denied():
    assert ticket_update_denial("nobody", S.OPEN, {})
