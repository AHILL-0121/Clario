from types import SimpleNamespace

from app.config import settings
from app.core.client_ip import client_ip


def _req(headers, host="10.0.0.5"):
    return SimpleNamespace(
        headers={k.lower(): v for k, v in headers.items()},
        client=SimpleNamespace(host=host),
    )


def test_prefers_x_real_ip(monkeypatch):
    monkeypatch.setattr(settings, "TRUST_PROXY_HEADERS", True)
    assert client_ip(_req({"X-Real-IP": "1.2.3.4", "X-Forwarded-For": "9.9.9.9, 5.6.7.8"})) == "1.2.3.4"


def test_uses_last_forwarded_hop_only(monkeypatch):
    monkeypatch.setattr(settings, "TRUST_PROXY_HEADERS", True)
    assert client_ip(_req({"X-Forwarded-For": "spoofed, 5.6.7.8"})) == "5.6.7.8"


def test_falls_back_to_peer(monkeypatch):
    monkeypatch.setattr(settings, "TRUST_PROXY_HEADERS", True)
    assert client_ip(_req({})) == "10.0.0.5"


def test_ignores_headers_when_untrusted(monkeypatch):
    monkeypatch.setattr(settings, "TRUST_PROXY_HEADERS", False)
    assert client_ip(_req({"X-Real-IP": "1.2.3.4"})) == "10.0.0.5"
