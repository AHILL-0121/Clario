"""
Client IP resolution for per-IP rate limits (S-07 / I-04).

In the compose deployment the backend is only reachable through nginx, which sets
X-Real-IP to the peer address it saw and appends that same address as the last
X-Forwarded-For entry. We trust exactly that one hop: X-Real-IP first, otherwise the
right-most X-Forwarded-For entry. Anything further left is client-supplied and ignored.
Set TRUST_PROXY_HEADERS=false when the backend is exposed directly.
"""

from typing import Optional

from app.config import settings


def client_ip(request) -> str:
    if settings.TRUST_PROXY_HEADERS:
        real_ip: Optional[str] = request.headers.get("x-real-ip")
        if real_ip and real_ip.strip():
            return real_ip.strip()
        xff: Optional[str] = request.headers.get("x-forwarded-for")
        if xff:
            last = xff.split(",")[-1].strip()
            if last:
                return last
    client = getattr(request, "client", None)
    return client.host if client and client.host else "127.0.0.1"
