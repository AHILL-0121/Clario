"""
RAG Service – FAISS-backed vector retrieval with per-tenant index management.
Embeddings: sentence-transformers all-MiniLM-L6-v2

Persistence (W-01): the `embeddings` table (chunk_text + vector) is the source of
truth. Each worker keeps an in-memory FAISS index per tenant and rebuilds it
lazily whenever the tenant's rows in the table change (cheap signature check on
every retrieve), so KB edits made on one worker are picked up by all workers
and survive restarts.
"""

import asyncio
import threading
from datetime import datetime
from typing import Dict, List, Optional, Tuple
import uuid

import structlog
import numpy as np
from sqlalchemy import select, delete, func, text, exists, and_, cast, String

from app.config import settings

log = structlog.get_logger()

KB_SOURCE_TYPE = "knowledge_base"
_KB_BACKFILL_LOCK_KEY = 72_310_001  # arbitrary pg advisory-lock key

_INDEXES: Dict[str, "TenantIndex"] = {}   # tenant_id -> TenantIndex
_MODEL = None                              # shared SentenceTransformer (lazy)
_MODEL_LOCK = threading.Lock()             # executor threads may race on first load

Signature = Tuple[int, Optional[datetime]]


class TenantIndex:
    def __init__(self, tenant_id: str, signature: Signature):
        self.tenant_id = tenant_id
        self.signature = signature
        self.texts: List[str] = []
        self.index = None

    def build(self, vectors: List[List[float]], texts: List[str]):
        self.texts = list(texts)
        if not vectors:
            self.index = None
            return
        import faiss
        mat = np.asarray(vectors, dtype="float32")
        self.index = faiss.IndexFlatL2(mat.shape[1])
        self.index.add(mat)

    @property
    def size(self) -> int:
        return 0 if self.index is None else int(self.index.ntotal)

    def search(self, query_emb: np.ndarray, k: int) -> List[Dict]:
        if self.size == 0:
            return []
        k = min(k, self.size)
        distances, indices = self.index.search(query_emb.reshape(1, -1).astype("float32"), k)
        return [
            {"text": self.texts[i], "score": float(distances[0][j])}
            for j, i in enumerate(indices[0])
            if i >= 0
        ]


def kb_entry_text(title: str, content: str) -> str:
    return f"{(title or '').strip()}\n\n{(content or '').strip()}".strip()


class RAGService:
    def _get_model(self):
        """Process-wide SentenceTransformer singleton, shared by every RAGService instance (W-17)."""
        global _MODEL
        if _MODEL is None:
            with _MODEL_LOCK:
                if _MODEL is None:
                    from sentence_transformers import SentenceTransformer
                    _MODEL = SentenceTransformer(settings.EMBEDDING_MODEL)
        return _MODEL

    def _embed(self, text_value: str) -> np.ndarray:
        return self._get_model().encode([text_value])[0]  # type: ignore

    def _embed_many(self, texts: List[str]) -> List[List[float]]:
        embs = self._get_model().encode(texts)  # type: ignore
        return [[float(x) for x in row] for row in embs]

    def _chunk_text(self, text_value: str) -> List[str]:
        words = text_value.split()
        chunks = []
        for i in range(0, len(words), settings.CHUNK_SIZE - settings.CHUNK_OVERLAP):
            chunk = " ".join(words[i : i + settings.CHUNK_SIZE])
            if chunk:
                chunks.append(chunk)
        return chunks

    async def ingest_text(
        self,
        text: str,
        tenant_id: str,
        source_type: str = KB_SOURCE_TYPE,
        source_id: Optional[str] = None,
    ) -> int:
        """Chunk, embed and persist `text` for a tenant. Returns the number of chunks stored."""
        from app.database import AsyncSessionLocal
        from app.models.embedding import Embedding

        chunks = self._chunk_text(text)
        if not chunks:
            return 0
        loop = asyncio.get_running_loop()
        vectors = await loop.run_in_executor(None, self._embed_many, chunks)

        tid = uuid.UUID(str(tenant_id))
        async with AsyncSessionLocal() as db:
            for chunk, vec in zip(chunks, vectors):
                db.add(Embedding(
                    tenant_id=tid,
                    source_type=source_type,
                    source_id=source_id,
                    chunk_text=chunk,
                    vector=vec,
                ))
            await db.commit()

        _INDEXES.pop(str(tenant_id), None)
        log.info("Ingested chunks", tenant_id=str(tenant_id), count=len(chunks), source=source_type, source_id=source_id)
        return len(chunks)

    async def delete_source(self, tenant_id: str, source_type: str, source_id: str) -> None:
        """Remove every stored chunk for one source (e.g. a deleted KB article)."""
        from app.database import AsyncSessionLocal
        from app.models.embedding import Embedding

        async with AsyncSessionLocal() as db:
            await db.execute(
                delete(Embedding).where(
                    Embedding.tenant_id == uuid.UUID(str(tenant_id)),
                    Embedding.source_type == source_type,
                    Embedding.source_id == source_id,
                )
            )
            await db.commit()
        _INDEXES.pop(str(tenant_id), None)

    async def _load_index(self, tenant_id: str) -> TenantIndex:
        """Return this worker's index for the tenant, rebuilding it if the DB rows changed."""
        from app.database import AsyncSessionLocal
        from app.models.embedding import Embedding

        tid = uuid.UUID(str(tenant_id))
        async with AsyncSessionLocal() as db:
            sig_row = (await db.execute(
                select(func.count(Embedding.id), func.max(Embedding.created_at)).where(
                    Embedding.tenant_id == tid,
                    Embedding.vector.isnot(None),
                )
            )).one()
            signature: Signature = (int(sig_row[0] or 0), sig_row[1])

            cached = _INDEXES.get(str(tenant_id))
            if cached is not None and cached.signature == signature:
                return cached

            rows = (await db.execute(
                select(Embedding.chunk_text, Embedding.vector)
                .where(Embedding.tenant_id == tid, Embedding.vector.isnot(None))
                .order_by(Embedding.created_at, Embedding.id)
            )).all()

        idx = TenantIndex(str(tenant_id), signature)
        idx.build([list(r.vector) for r in rows], [r.chunk_text for r in rows])
        _INDEXES[str(tenant_id)] = idx
        return idx

    async def retrieve(self, query: str, tenant_id: str, k: int = None) -> List[Dict]:
        k = k or settings.TOP_K_RESULTS
        idx = await self._load_index(tenant_id)
        if idx.size == 0:
            return []  # nothing indexed for this tenant — skip loading the model
        loop = asyncio.get_running_loop()
        emb = await loop.run_in_executor(None, self._embed, query)
        return idx.search(emb, k)


async def backfill_kb_embeddings() -> int:
    """
    Embed KB articles that have no stored vectors yet (e.g. created before W-01).
    Guarded by a Postgres advisory lock so only one worker does the work.
    """
    from app.database import engine, AsyncSessionLocal
    from app.models.embedding import Embedding
    from app.models.kb_entry import KBEntry

    rag = RAGService()
    done = 0
    try:
        async with engine.connect() as conn:
            if conn.dialect.name != "postgresql":
                return 0
            got = (await conn.execute(
                text("SELECT pg_try_advisory_lock(:k)"), {"k": _KB_BACKFILL_LOCK_KEY}
            )).scalar()
            await conn.commit()
            if not got:
                return 0
            try:
                async with AsyncSessionLocal() as db:
                    has_vectors = exists().where(and_(
                        Embedding.tenant_id == KBEntry.tenant_id,
                        Embedding.source_type == KB_SOURCE_TYPE,
                        Embedding.source_id == cast(KBEntry.id, String),
                    ))
                    entries = (await db.execute(
                        select(KBEntry.id, KBEntry.tenant_id, KBEntry.title, KBEntry.content)
                        .where(~has_vectors)
                    )).all()
                for e in entries:
                    try:
                        await rag.ingest_text(
                            kb_entry_text(e.title, e.content), str(e.tenant_id), KB_SOURCE_TYPE, str(e.id)
                        )
                        done += 1
                    except Exception as exc:
                        log.warning("KB backfill failed for entry", kb_id=str(e.id), error=str(exc))
            finally:
                await conn.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": _KB_BACKFILL_LOCK_KEY})
                await conn.commit()
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        log.warning("KB embedding backfill skipped", error=str(exc))
    if done:
        log.info("KB embedding backfill complete", entries=done)
    return done
