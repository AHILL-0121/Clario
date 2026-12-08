"""
Shared slowapi limiter (S-07).

Routers import `limiter` from here (not from app.main) to avoid circular imports.
Decorated endpoints MUST accept a `request: Request` parameter — slowapi needs it.

Keys are the client IP as reported by nginx (see app/core/client_ip.py; only the
first proxy hop is trusted).
Storage is in-memory (per worker process).
"""
from slowapi import Limiter

from app.core.client_ip import client_ip

limiter = Limiter(key_func=client_ip)

# Per-IP limits
LOGIN_LIMIT = "10/minute"
REGISTER_LIMIT = "5/minute"
PUBLIC_READ_LIMIT = "60/minute"
PUBLIC_WRITE_LIMIT = "20/minute"
PUBLIC_AI_LIMIT = "15/minute"     # endpoints that trigger LLM calls
PUBLIC_CREATE_LIMIT = "10/minute" # endpoints that create tickets/customers
