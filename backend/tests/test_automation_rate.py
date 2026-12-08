import asyncio
import uuid

from tests.conftest import FakeResult, FakeSession

from app.services.analytics_service import compute_automation_rate


def test_rate_is_automated_over_resolved():
    db = FakeSession([FakeResult(8), FakeResult(6)])
    out = asyncio.run(compute_automation_rate(db, uuid.uuid4()))
    assert out == {"rate": 0.75, "resolved": 8, "automated": 6}
    # the second query must exclude tickets that have an AGENT message
    sql = str(db.statements[1])
    assert "EXISTS" in sql and "messages.sender" in sql


def test_rate_zero_when_nothing_resolved():
    db = FakeSession([FakeResult(0), FakeResult(0)])
    out = asyncio.run(compute_automation_rate(db, str(uuid.uuid4())))
    assert out["rate"] == 0.0
