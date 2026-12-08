from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import text
from sqlalchemy.engine import make_url
from app.config import settings


def async_database_url(raw: str) -> str:
    """
    Accept the plain `postgresql://` URLs hosted providers hand out (Neon, Supabase, ...)
    and adapt them for asyncpg: force the async driver, translate libpq's `sslmode`
    to asyncpg's `ssl`, and drop libpq-only options asyncpg would reject.
    """
    url = make_url(raw)
    if url.drivername in ("postgres", "postgresql", "postgresql+psycopg2"):
        url = url.set(drivername="postgresql+asyncpg")
    if url.drivername == "postgresql+asyncpg":
        query = dict(url.query)
        if "sslmode" in query:
            query.setdefault("ssl", query.pop("sslmode"))
        query.pop("channel_binding", None)
        url = url.set(query=query)
    return url.render_as_string(hide_password=False)


engine = create_async_engine(
    async_database_url(settings.DATABASE_URL),
    pool_size=settings.DATABASE_POOL_SIZE,
    max_overflow=20,
    echo=False,          # SQLAlchemy SQL logs suppressed; use structlog for app-level logging
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


async def init_db():
    """Create all tables on startup and apply lightweight idempotent schema sync."""
    import app.models  # noqa: F401 – registers all ORM models with Base.metadata
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        if conn.dialect.name == "postgresql":
            # Keep older databases compatible when new columns are added to existing tables.
            await conn.execute(text("ALTER TABLE tickets ADD COLUMN IF NOT EXISTS share_token VARCHAR(64)"))
            await conn.execute(text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_tickets_share_token "
                "ON tickets (share_token) WHERE share_token IS NOT NULL"
            ))
            # W-01: persisted embedding vectors + lookup index for per-source deletes
            await conn.execute(text("ALTER TABLE embeddings ADD COLUMN IF NOT EXISTS vector REAL[]"))
            await conn.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_embeddings_tenant_source "
                "ON embeddings (tenant_id, source_type, source_id)"
            ))
