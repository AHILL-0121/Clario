import asyncio
import uuid

import pytest
from fastapi import HTTPException

from tests.conftest import FakeResult, FakeSession

from app.services.quota import consume_ticket_quota


def test_consumes_when_under_limit():
    db = FakeSession([FakeResult(row=(uuid.uuid4(),))])
    asyncio.run(consume_ticket_quota(db, uuid.uuid4()))
    assert len(db.statements) == 1


def test_402_when_limit_reached():
    db = FakeSession([FakeResult(row=None), FakeResult(value=uuid.uuid4())])
    with pytest.raises(HTTPException) as exc:
        asyncio.run(consume_ticket_quota(db, uuid.uuid4()))
    assert exc.value.status_code == 402


def test_no_subscription_is_unlimited():
    db = FakeSession([FakeResult(row=None), FakeResult(value=None)])
    asyncio.run(consume_ticket_quota(db, uuid.uuid4()))
