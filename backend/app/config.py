from pydantic_settings import BaseSettings
from functools import lru_cache
from typing import List, Optional


class Settings(BaseSettings):
    # App
    APP_NAME: str = "AI Support SaaS"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = False
    SECRET_KEY: str = "change-me-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24h

    # Database
    DATABASE_URL: str = "postgresql+asyncpg://postgres:password@localhost:5432/ai_support"
    DATABASE_POOL_SIZE: int = 10

    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/1"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/2"

    # AI / Ollama
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    OLLAMA_MODEL: str = "llama3.1:8b"
    AI_TIMEOUT_SECONDS: int = 30
    EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"

    # FAISS
    FAISS_INDEX_PATH: str = "./data/faiss_index"
    CHUNK_SIZE: int = 512
    CHUNK_OVERLAP: int = 50
    TOP_K_RESULTS: int = 5

    # Whisper
    WHISPER_MODEL: str = "base"

    # Escalation
    ESCALATION_THRESHOLD: float = 0.7

    # Email
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    FROM_EMAIL: str = "noreply@aisupporthub.com"
    IMAP_HOST: str = "imap.gmail.com"
    IMAP_PORT: int = 993

    # Frontend
    FRONTEND_URL: str = "http://localhost:3000"

    # Subscription limits
    BASIC_TICKET_LIMIT: int = 500
    PRO_TICKET_LIMIT: int = 5000
    PREMIUM_TICKET_LIMIT: int = 999999
    BASIC_AGENT_LIMIT: int = 3
    PRO_AGENT_LIMIT: int = 15
    PREMIUM_AGENT_LIMIT: int = 999999

    # Reverse proxy: trust X-Real-IP / last X-Forwarded-For hop (set by our nginx) for rate limiting.
    # Set to false if the backend port is reachable directly by clients.
    TRUST_PROXY_HEADERS: bool = True

    # Demo seed scripts only (never used by the app itself)
    SEED_PASSWORD: str = ""

    # CORS
    ALLOWED_ORIGINS: List[str] = ["http://localhost:3000"]

    # Webhook secrets (add per-CRM in env)
    ZOHO_WEBHOOK_SECRET: str = ""
    HUBSPOT_WEBHOOK_SECRET: str = ""
    SHOPIFY_WEBHOOK_SECRET: str = ""
    GENERIC_WEBHOOK_SECRET: str = ""
    # Public base URL HubSpot calls (e.g. https://support.example.com); needed for v3 signatures behind a proxy
    WEBHOOK_PUBLIC_BASE_URL: str = ""

    class Config:
        env_file = ".env"
        case_sensitive = True


# Known placeholder / default values that must never be used as a JWT secret.
_INSECURE_SECRET_KEYS = {
    "change-me-in-production",
    "your-super-secret-key-change-in-production",
    "secret",
    "changeme",
    "change-me",
}
_MIN_SECRET_KEY_BYTES = 32


def validate_secret_key(s: "Settings") -> Optional[str]:
    """
    Refuse to run with a default/placeholder or short SECRET_KEY (raises RuntimeError).
    In DEBUG mode it returns a warning message instead, so local dev still boots.
    Returns None when the key is acceptable.
    """
    key = s.SECRET_KEY or ""
    problems = []
    if key.strip().lower() in _INSECURE_SECRET_KEYS:
        problems.append("SECRET_KEY is a known default/placeholder value")
    if len(key.encode("utf-8")) < _MIN_SECRET_KEY_BYTES:
        problems.append(f"SECRET_KEY is shorter than {_MIN_SECRET_KEY_BYTES} bytes")
    if not problems:
        return None

    msg = (
        "; ".join(problems)
        + ". Generate one with: python -c \"import secrets; print(secrets.token_urlsafe(48))\""
    )
    if s.DEBUG:
        return "INSECURE SECRET_KEY - allowed only because DEBUG=true. " + msg
    raise RuntimeError("Refusing to start: " + msg)


@lru_cache()
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
