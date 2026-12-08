"""
Unit tests that run without Postgres, Redis or Ollama.

If optional runtime deps (structlog) are missing locally, a tiny stand-in is
installed so pure modules can be imported; inside the Docker image the real
packages are used.
"""
import os
import sys
import types

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

try:
    import structlog  # noqa: F401
except ImportError:  # pragma: no cover - local convenience only
    class _Log:
        def __getattr__(self, name):
            return lambda *a, **k: None

    _stub = types.ModuleType("structlog")
    _stub.get_logger = lambda *a, **k: _Log()
    sys.modules["structlog"] = _stub


class FakeResult:
    def __init__(self, value=None, row=None):
        self._value = value
        self._row = row

    def scalar(self):
        return self._value

    def scalar_one_or_none(self):
        return self._value

    def first(self):
        return self._row


class FakeSession:
    """Returns queued results from execute(), in order; records the statements."""

    def __init__(self, results):
        self._results = list(results)
        self.statements = []

    async def execute(self, stmt, *args, **kwargs):
        self.statements.append(stmt)
        return self._results.pop(0)
