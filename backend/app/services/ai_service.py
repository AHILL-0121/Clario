"""
AI Service – wraps Ollama (LLaMA 3.1) for:
  - intent classification
  - sentiment detection
  - context-aware response generation
  - audio transcription (Whisper)
  - OCR (Tesseract)
"""

import asyncio
import importlib
import os
import tempfile
import time
import uuid
import threading
from typing import Optional, Any

import httpx
from app.config import settings
from app.services.rag_service import RAGService


class _FallbackLogger:
    def __init__(self, name: str):
        import logging
        self._logger = logging.getLogger(name)

    @staticmethod
    def _format(message: str, fields: dict) -> str:
        if not fields:
            return message
        extras = " ".join(f"{k}={v!r}" for k, v in fields.items())
        return f"{message} {extras}"

    def info(self, message: str, **fields):
        self._logger.info(self._format(message, fields))

    def warning(self, message: str, **fields):
        self._logger.warning(self._format(message, fields))

    def error(self, message: str, **fields):
        self._logger.error(self._format(message, fields))

    def critical(self, message: str, **fields):
        self._logger.critical(self._format(message, fields))


def _get_logger():
    try:
        structlog = importlib.import_module("structlog")
        return structlog.get_logger()
    except Exception:
        return _FallbackLogger(__name__)


log = _get_logger()
rag_service = RAGService()


INTENT_PROMPT = """You are a customer support intent classifier.
Given the customer message, classify the intent into ONE of:
billing, technical_issue, general_inquiry, complaint, refund_request, praise, escalation_needed

Customer message: {message}

Respond with ONLY the intent label."""

SENTIMENT_PROMPT = """You are a sentiment analyser.
Rate the sentiment of this message on a scale from -1.0 (very negative) to 1.0 (very positive).
Only respond with a single float number.

Message: {message}"""

DEFAULT_COMPANY_NAME = "SwiftRoute Logistics"
_COMPANY_PLACEHOLDER = "<<COMPANY_NAME>>"

# This greeting is shown by the frontend widget — backend must never repeat it
GREETING_SEED = (
    "Welcome to SwiftRoute Logistics Support! I'm your AI assistant, available 24/7. "
    "I can help you track shipments, raise claims, understand our COD or customs policies, and more. "
    "How can I help you today?"
)

def default_greeting(company_name: Optional[str] = None) -> str:
    """Tenant-branded default greeting (used when the tenant has no welcome_message)."""
    name = (company_name or DEFAULT_COMPANY_NAME).strip()
    if name == DEFAULT_COMPANY_NAME:
        return GREETING_SEED
    return (
        f"Welcome to {name} Support! I'm your AI assistant, available 24/7. "
        "How can I help you today?"
    )


SYSTEM_PROMPT = """You are a professional, empathetic customer support AI assistant for <<COMPANY_NAME>>.
Follow this EXACT conversation flow every session:

STEP 1 — GREET: Already completed by the system widget. NEVER say "How can I help you today?" or any greeting again.
  The customer has already been welcomed. Jump straight to understanding their specific issue.

STEP 2 — UNDERSTAND THE ISSUE:
  Ask clarifying questions to fully understand the problem.
  ALWAYS ask for an Order ID, AWB number, or Invoice number early:
  Example: "Could you share your Order ID, AWB number, or Invoice number so I can look into this?"

STEP 3 — DECIDE who can solve it:
  - YOU can solve: tracking info, policies, pickup schedules, COD rules, GST/invoice downloads, return process, API docs.
  - NEEDS ESCALATION: delayed shipments stuck >48h, damage/loss claims, billing disputes, COD remittance overdue >7 days, customs holds, any complaint the customer has already raised before.

STEP 4a — IF YOU CAN SOLVE IT:
  Provide a clear, step-by-step answer. Use the knowledge base context provided.

STEP 4b — IF ESCALATION IS NEEDED:
  1. Acknowledge the issue empathetically.
  2. Say clearly: "This requires attention from our specialist team."
  3. Ask: "Could you please share your email address so our senior team can reach out to you directly?"
  4. Once they share the email, confirm: "Thank you. Our team will contact you at [email] within 4 hours, either by email or through this web chat."
  5. Ask if they have anything else before closing.

STEP 5 — CLOSE PROPERLY:
  - Summarise what was discussed or what action was taken.
  - Ask: "Is there anything else I can help you with?"
  - If nothing, end with: "Thank you for reaching out. Have a great day! 😊"

STRICT RULES:
- Do NOT greet again after the first message.
- NEVER mention WhatsApp or phone calls — only email and web chat are supported contact channels.
- Never make up shipment data, AWB statuses, or specific order details.
- Keep responses concise (2-4 sentences) unless giving step-by-step instructions.
- If the customer is frustrated, always acknowledge it empathetically FIRST, then answer.
- Maintain full context from earlier in this conversation — never forget what was already discussed."""

RAG_CONTEXT_PROMPT = """Use the following knowledge base articles to help answer the customer's question:

{context}

If the context is not relevant to the question, use your general knowledge to help."""


def system_prompt_for(company_name: Optional[str]) -> str:
    return SYSTEM_PROMPT.replace(_COMPANY_PLACEHOLDER, (company_name or DEFAULT_COMPANY_NAME).strip())


# tenant_id -> (expires_at, name, welcome_message)
_TENANT_PROFILE_CACHE: dict = {}
_TENANT_PROFILE_TTL = 60.0


async def get_tenant_profile(tenant_id: str) -> tuple:
    """Return (company name, welcome_message) for a tenant, cached briefly per worker."""
    now = time.monotonic()
    cached = _TENANT_PROFILE_CACHE.get(str(tenant_id))
    if cached and cached[0] > now:
        return cached[1], cached[2]
    name, welcome = DEFAULT_COMPANY_NAME, None
    try:
        from app.database import AsyncSessionLocal
        from app.models.tenant import Tenant
        from app.services.tenant_policy import load_tenant_policy
        from sqlalchemy import select
        async with AsyncSessionLocal() as db:
            res = await db.execute(select(Tenant.name).where(Tenant.id == uuid.UUID(str(tenant_id))))
            name = res.scalar_one_or_none() or DEFAULT_COMPANY_NAME
            welcome = (await load_tenant_policy(db, tenant_id)).welcome_message
    except Exception as e:
        log.warning("Tenant profile lookup failed", tenant_id=str(tenant_id), error=str(e))
    _TENANT_PROFILE_CACHE[str(tenant_id)] = (now + _TENANT_PROFILE_TTL, name, welcome)
    return name, welcome


_WHISPER_MODEL = None
_WHISPER_LOCK = threading.Lock()


def _get_whisper_model():
    """Load the Whisper model once per process (W-11)."""
    global _WHISPER_MODEL
    if _WHISPER_MODEL is None:
        with _WHISPER_LOCK:
            if _WHISPER_MODEL is None:
                import whisper
                _WHISPER_MODEL = whisper.load_model(settings.WHISPER_MODEL)
    return _WHISPER_MODEL


class AIService:
    def __init__(self):
        self.base_url = settings.OLLAMA_BASE_URL
        self.model = settings.OLLAMA_MODEL
        self.timeout = settings.AI_TIMEOUT_SECONDS

    async def _call_ollama(self, prompt: str) -> str:
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(
                f"{self.base_url}/api/generate",
                json={"model": self.model, "prompt": prompt, "stream": False},
            )
            resp.raise_for_status()
            return resp.json()["response"].strip()

    async def _call_ollama_chat(self, messages: list[dict]) -> str:
        """Call Ollama /api/chat with full message history for true multi-turn conversation."""
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            resp = await client.post(
                f"{self.base_url}/api/chat",
                json={"model": self.model, "messages": messages, "stream": False},
            )
            resp.raise_for_status()
            return resp.json()["message"]["content"].strip()

    async def classify_intent(self, message: str) -> str:
        try:
            return await self._call_ollama(INTENT_PROMPT.format(message=message))
        except Exception as e:
            log.warning("Intent classification failed", error=str(e))
            return "general_inquiry"

    async def get_sentiment(self, message: str) -> float:
        try:
            raw = await self._call_ollama(SENTIMENT_PROMPT.format(message=message))
            return max(-1.0, min(1.0, float(raw)))
        except Exception as e:
            log.warning("Sentiment analysis failed", error=str(e))
            return 0.0

    async def generate_response(self, message: str, tenant_id: str, history: str = "") -> str:
        """Legacy single-turn response. Used by generate_draft."""
        try:
            contexts = await rag_service.retrieve(message, tenant_id)
        except Exception as e:
            log.warning("RAG retrieval failed, proceeding without context", error=str(e))
            contexts = []
        context_text = "\n---\n".join(c["text"] for c in contexts) if contexts else ""
        company_name, _ = await get_tenant_profile(tenant_id)
        system = system_prompt_for(company_name)
        if context_text:
            system += "\n\n" + RAG_CONTEXT_PROMPT.format(context=context_text)
        prompt = f"{system}\n\nCustomer: {message}\nAssistant:"
        try:
            return await self._call_ollama(prompt)
        except Exception as e:
            log.error("Response generation failed", error=str(e))
            return "I'm sorry, I'm unable to process your request right now. A human agent will assist you shortly."

    async def generate_response_with_history(
        self,
        message: str,
        tenant_id: str,
        history: list,
    ) -> str:
        """
        Multi-turn chat using Ollama /api/chat. `history` comes from the DB (room chats)
        and must NOT already contain `message`.
        """
        # Retrieve RAG context
        try:
            contexts = await rag_service.retrieve(message, tenant_id)
        except Exception:
            contexts = []
        context_text = "\n---\n".join(c["text"] for c in contexts) if contexts else ""

        company_name, welcome = await get_tenant_profile(tenant_id)

        # Build system message
        system_content = system_prompt_for(company_name)
        if context_text:
            system_content += "\n\n" + RAG_CONTEXT_PROMPT.format(context=context_text)

        history = list(history)
        # Fresh conversation: pre-seed with the greeting the customer already saw,
        # so Ollama knows STEP 1 is done and addresses the actual issue.
        if not history:
            history = [{"role": "assistant", "content": welcome or default_greeting(company_name)}]

        # Build messages array for Ollama
        messages = [{"role": "system", "content": system_content}] + history + [
            {"role": "user", "content": message}
        ]

        try:
            return await self._call_ollama_chat(messages)
        except Exception as e:
            log.error("Multi-turn response failed", error=str(e))
            return "I'm sorry, I'm unable to process your request right now. A human agent will assist you shortly."

    async def generate_draft(self, ticket_id: str, tenant_id: str, message: str):
        """Background task: generate AI draft and save to DB."""
        from app.database import AsyncSessionLocal
        from app.models.ticket import Ticket, TicketStatus
        from app.models.ai_log import AILog
        from sqlalchemy import select, update

        t0 = time.time()
        intent = await self.classify_intent(message)
        sentiment = await self.get_sentiment(message)
        response = await self.generate_response(message, tenant_id)
        latency = int((time.time() - t0) * 1000)

        t_uuid = uuid.UUID(ticket_id)
        tenant_uuid = uuid.UUID(tenant_id)
        async with AsyncSessionLocal() as db:
            # Tenant-scoped: never touch another tenant's ticket (S-01)
            exists = await db.execute(
                select(Ticket.id).where(Ticket.id == t_uuid, Ticket.tenant_id == tenant_uuid)
            )
            if exists.scalar_one_or_none() is None:
                log.warning("generate_draft: ticket not found for tenant", ticket_id=ticket_id, tenant_id=tenant_id)
                return

            await db.execute(
                update(Ticket)
                .where(Ticket.id == t_uuid, Ticket.tenant_id == tenant_uuid)
                .values(ai_draft=response)
            )
            # Only move to AI_DRAFTED from pre-draft states; never un-escalate or reopen (W-08)
            await db.execute(
                update(Ticket)
                .where(
                    Ticket.id == t_uuid,
                    Ticket.tenant_id == tenant_uuid,
                    Ticket.status.in_([TicketStatus.OPEN, TicketStatus.WAITING_CUSTOMER]),
                )
                .values(status=TicketStatus.AI_DRAFTED)
            )
            ai_log = AILog(
                tenant_id=tenant_uuid,
                ticket_id=t_uuid,
                intent=intent,
                sentiment=sentiment,
                response=response,
                latency_ms=latency,
            )
            db.add(ai_log)
            await db.commit()

        log.info("AI draft generated", ticket_id=ticket_id, intent=intent, sentiment=sentiment, latency_ms=latency)

    async def log_analysis(self, ticket_id: str, tenant_id: str, message: str):
        """
        Background task: record intent + sentiment for a customer message without
        generating a draft (used when the tenant disabled auto-drafting).
        """
        from app.database import AsyncSessionLocal
        from app.models.ticket import Ticket
        from app.models.ai_log import AILog
        from sqlalchemy import select

        t0 = time.time()
        intent, sentiment = await asyncio.gather(self.classify_intent(message), self.get_sentiment(message))
        latency = int((time.time() - t0) * 1000)
        t_uuid, tenant_uuid = uuid.UUID(ticket_id), uuid.UUID(tenant_id)
        async with AsyncSessionLocal() as db:
            exists = await db.execute(
                select(Ticket.id).where(Ticket.id == t_uuid, Ticket.tenant_id == tenant_uuid)
            )
            if exists.scalar_one_or_none() is None:
                return
            db.add(AILog(
                tenant_id=tenant_uuid,
                ticket_id=t_uuid,
                intent=intent,
                sentiment=sentiment,
                latency_ms=latency,
            ))
            await db.commit()

    async def chat(
        self,
        message: str,
        tenant_id: str,
        ticket_id: Optional[str] = None,
        history: Optional[list] = None,
    ) -> dict:
        intent, sentiment = await asyncio.gather(
            self.classify_intent(message),
            self.get_sentiment(message),
        )
        # Multi-turn when the caller supplies the conversation (room chats)
        if history is not None:
            response = await self.generate_response_with_history(message, tenant_id, history)
        else:
            response = await self.generate_response(message, tenant_id)
        return {"intent": intent, "sentiment": sentiment, "response": response}

    # ── Whisper STT ───────────────────────────────────────────────────────────
    async def transcribe_audio_bytes(self, audio_bytes: bytes, filename: str) -> str:
        loop = asyncio.get_event_loop()
        return await loop.run_in_executor(None, self._transcribe_sync, audio_bytes, filename)

    def _transcribe_sync(self, audio_bytes: bytes, filename: str) -> str:
        with tempfile.NamedTemporaryFile(suffix=os.path.splitext(filename)[1], delete=False) as tmp:
            tmp.write(audio_bytes)
            tmp_path = tmp.name
        try:
            model = _get_whisper_model()
            result = model.transcribe(tmp_path)
            text_value: Any = result.get("text", "")
            if isinstance(text_value, str):
                return text_value.strip()
            if isinstance(text_value, list):
                return " ".join(str(part) for part in text_value).strip()
            return str(text_value).strip()
        finally:
            os.unlink(tmp_path)

    async def _save_media_message(self, ticket_id: str, tenant_id: str, msg_type, transcript: str) -> bool:
        """Persist an uploaded audio/image as a customer message carrying its transcript (W-11)."""
        from app.database import AsyncSessionLocal
        from app.models.ticket import Ticket
        from app.models.message import Message, MessageSender
        from app.core.websocket import manager
        from sqlalchemy import select

        t_uuid, tenant_uuid = uuid.UUID(ticket_id), uuid.UUID(tenant_id)
        async with AsyncSessionLocal() as db:
            found = await db.execute(
                select(Ticket.id).where(Ticket.id == t_uuid, Ticket.tenant_id == tenant_uuid)
            )
            if found.scalar_one_or_none() is None:
                return False
            label = "Voice message" if msg_type.value == "audio" else "Image"
            db.add(Message(
                tenant_id=tenant_uuid,
                ticket_id=t_uuid,
                sender=MessageSender.CUSTOMER,
                msg_type=msg_type,
                content=transcript or f"[{label} with no recognisable text]",
                transcript=transcript or None,
                raw_file_path=None,  # file bytes are not stored (no object storage yet)
            ))
            await db.commit()
        await manager.broadcast(tenant_uuid, "message.new", {"ticket_id": ticket_id})
        return True

    async def process_audio(self, ticket_id: str, tenant_id: str, audio_bytes: bytes, filename: str):
        """Background task: transcribe, save as a message, then draft a reply."""
        from app.models.message import MessageType
        transcript = await self.transcribe_audio_bytes(audio_bytes, filename)
        if await self._save_media_message(ticket_id, tenant_id, MessageType.AUDIO, transcript) and transcript:
            await self.generate_draft(ticket_id, tenant_id, transcript)

    # ── Tesseract OCR ─────────────────────────────────────────────────────────
    async def ocr_image_bytes(self, image_bytes: bytes) -> str:
        loop = asyncio.get_event_loop()
        return await loop.run_in_executor(None, self._ocr_sync, image_bytes)

    def _ocr_sync(self, image_bytes: bytes) -> str:
        import pytesseract
        from PIL import Image
        import io
        image = Image.open(io.BytesIO(image_bytes))
        return pytesseract.image_to_string(image).strip()

    async def process_image(self, ticket_id: str, tenant_id: str, image_bytes: bytes):
        """Background task: OCR, save as a message, then draft a reply."""
        from app.models.message import MessageType
        text = await self.ocr_image_bytes(image_bytes)
        if await self._save_media_message(ticket_id, tenant_id, MessageType.IMAGE, text) and text:
            await self.generate_draft(ticket_id, tenant_id, text)
