"""Guard for the demo seed scripts (I-07)."""

import sys

from app.config import settings


def require_seed_password() -> str:
    """
    Seeds create/reset demo accounts, so they only run in DEBUG mode and take the
    shared demo password from SEED_PASSWORD (env or backend/.env) instead of the repo.
    """
    if not settings.DEBUG:
        sys.exit("Refusing to run seed script: DEBUG is false. Seeds are for local/demo environments only.")
    password = (settings.SEED_PASSWORD or "").strip()
    if len(password) < 8:
        sys.exit("Set SEED_PASSWORD (at least 8 characters) in the environment or backend/.env to run seeds.")
    return password
