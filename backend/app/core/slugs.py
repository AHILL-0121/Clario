"""Tenant slug helpers (S-14). Pure logic; the DB lookup is injected so it can be unit-tested."""

import re
import uuid
from typing import Awaitable, Callable

SLUG_BASE_MAX = 80  # Tenant.slug is String(100); leaves room for a suffix


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (name or "").lower()).strip("-")


async def unique_slug(name: str, is_taken: Callable[[str], Awaitable[bool]], attempts: int = 5) -> str:
    """Slugify `name`; append a short random suffix while the slug is empty or already taken."""
    base = (slugify(name) or "company")[:SLUG_BASE_MAX]
    slug = base
    for _ in range(attempts):
        if not await is_taken(slug):
            return slug
        slug = f"{base}-{uuid.uuid4().hex[:6]}"
    return f"{base}-{uuid.uuid4().hex[:12]}"
