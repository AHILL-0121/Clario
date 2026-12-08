from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, UploadFile, File, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from app.database import get_db
from app.models.user import User
from app.models.customer import Customer
from app.models.ticket import Ticket, TicketStatus, TicketChannel
from app.models.message import Message, MessageSender, MessageType
from app.models.tenant import Tenant
from app.models.ai_log import AILog
from app.core.security import get_current_user
from app.core.permissions import require_supervisor
from app.core.uploads import read_upload_limited, AUDIO_TYPES, IMAGE_TYPES, MAX_BASE64_CHARS
from app.core.websocket import manager
from app.core.rate_limit import (
    limiter, PUBLIC_READ_LIMIT, PUBLIC_WRITE_LIMIT, PUBLIC_AI_LIMIT, PUBLIC_CREATE_LIMIT,
)
from app.services.ai_service import AIService, default_greeting
from app.services.rag_service import RAGService
from app.services.escalation_service import EscalationService
from app.services.tenant_policy import load_tenant_policy
from app.services.quota import consume_ticket_quota
from pydantic import BaseModel, Field
from typing import Optional
import time
import uuid as _uuid
from datetime import datetime, timezone

router = APIRouter()
ai_service = AIService()
rag_service = RAGService()
escalation_service = EscalationService()

# ── Public tenant ID — use Demo Company as the default inbox for public chats ──
# Managers of SwiftRoute (or whichever tenant) will be configured here
SWIFTROUTE_TENANT_ID = _uuid.UUID("a1b2c3d4-e5f6-7890-abcd-ef1234567890")


class ChatRequest(BaseModel):
    message: str
    ticket_id: Optional[_uuid.UUID] = None


class PublicRoomCreateRequest(BaseModel):
    tenant_slug: Optional[str] = None  # which company; defaults to the legacy public tenant
    customer_name: str
    customer_email: str
    order_reference: Optional[str] = None
    issue_summary: Optional[str] = None


class PublicRoomChatRequest(BaseModel):
    message: Optional[str] = Field("", max_length=10_000)
    image_base64: Optional[str] = Field(None, max_length=MAX_BASE64_CHARS)  # ~10 MB decoded (S-12)


class PublicRoomLeaveRequest(BaseModel):
    reason: Optional[str] = None


def _build_subject(issue_summary: Optional[str], order_reference: Optional[str]) -> str:
    subject = (issue_summary or "Web chat inquiry").strip()
    if order_reference:
        return f"[{order_reference.strip()}] {subject}"[:500]
    return subject[:500]


async def _resolve_public_tenant(tenant_slug: Optional[str], db: AsyncSession) -> Tenant:
    """
    D-01: pick the tenant for a public chat by slug. Without a slug, fall back to the
    legacy default public tenant so existing links/widgets keep working.
    """
    if tenant_slug and tenant_slug.strip():
        result = await db.execute(select(Tenant).where(Tenant.slug == tenant_slug.strip().lower()))
        tenant = result.scalar_one_or_none()
        if not tenant or not tenant.is_active:
            raise HTTPException(status_code=404, detail="Company not found")
        return tenant
    result = await db.execute(select(Tenant).where(Tenant.id == SWIFTROUTE_TENANT_ID))
    tenant = result.scalar_one_or_none()
    if not tenant or not tenant.is_active:
        raise HTTPException(status_code=404, detail="Public chat is not configured")
    return tenant


async def _get_ticket_by_room(room_id: str, db: AsyncSession) -> Ticket:
    # Room ids are unguessable share tokens, unique across tenants (D-01: any tenant).
    result = await db.execute(select(Ticket).where(Ticket.share_token == room_id))
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Chat room not found")
    return ticket


async def _room_history(ticket_id: _uuid.UUID, db: AsyncSession) -> list[dict]:
    """
    Build the LLM conversation from persisted room messages (the DB is the source of
    truth, W-14). Internal SYSTEM notes are never sent to the model (W-07).
    """
    result = await db.execute(
        select(Message.sender, Message.content)
        .where(Message.ticket_id == ticket_id, Message.sender != MessageSender.SYSTEM)
        .order_by(Message.created_at)
    )
    history: list[dict] = []
    for sender, content in result.all():
        if sender == MessageSender.CUSTOMER:
            history.append({"role": "user", "content": content})
        elif sender in (MessageSender.AI, MessageSender.AGENT):
            history.append({"role": "assistant", "content": content})
    return history[-40:]


async def _tenant_greeting(tenant: Tenant, db: AsyncSession) -> str:
    policy = await load_tenant_policy(db, tenant.id)
    return policy.welcome_message or default_greeting(tenant.name)


@router.get("/public/tenants/{tenant_slug}", tags=["Public"])
@limiter.limit(PUBLIC_READ_LIMIT)
async def get_public_tenant_branding(request: Request, tenant_slug: str, db: AsyncSession = Depends(get_db)):
    """Public branding for a company's chat page."""
    tenant = await _resolve_public_tenant(tenant_slug, db)
    return {
        "name": tenant.name,
        "slug": tenant.slug,
        "welcome_message": await _tenant_greeting(tenant, db),
    }


@router.post("/public/rooms", tags=["Public"])
@limiter.limit(PUBLIC_CREATE_LIMIT)
async def create_public_room(request: Request, body: PublicRoomCreateRequest, db: AsyncSession = Depends(get_db)):
    """
    Create a persistent room-backed ticket and return permanent room link token.
    Room URL format: /chat/{room_id}
    """
    tenant = await _resolve_public_tenant(body.tenant_slug, db)
    tenant_id = tenant.id
    greeting = await _tenant_greeting(tenant, db)

    # Find or create customer using email for continuity across rooms.
    customer_result = await db.execute(
        select(Customer).where(
            Customer.email == body.customer_email,
            Customer.tenant_id == tenant_id,
        )
    )
    customer = customer_result.scalar_one_or_none()
    if not customer:
        customer = Customer(
            id=_uuid.uuid4(),
            tenant_id=tenant_id,
            full_name=(body.customer_name or "Web Visitor").strip(),
            email=body.customer_email.strip(),
            is_vip=False,
        )
        db.add(customer)
        await db.flush()

    # D-02: public rooms create tickets, so they consume the tenant's ticket quota (402 when exhausted)
    await consume_ticket_quota(db, tenant_id)

    room_id = Ticket.generate_share_token()
    subject = _build_subject(body.issue_summary, body.order_reference)

    ticket = Ticket(
        id=_uuid.uuid4(),
        tenant_id=tenant_id,
        customer_id=customer.id,
        subject=subject,
        status=TicketStatus.OPEN,
        channel=TicketChannel.WEB_CHAT,
        share_token=room_id,
        frustration_score=0.0,
        created_at=datetime.now(timezone.utc),
    )
    db.add(ticket)
    await db.flush()

    open_note = (
        "[Public chat room created]\n"
        f"Customer: {customer.full_name}\n"
        f"Email: {customer.email or 'Not provided'}\n"
        f"Order/Reference: {body.order_reference or 'Not provided'}"
    )
    db.add(Message(
        id=_uuid.uuid4(),
        tenant_id=tenant_id,
        ticket_id=ticket.id,
        sender=MessageSender.SYSTEM,
        msg_type=MessageType.TEXT,
        content=open_note,
        created_at=datetime.now(timezone.utc),
    ))

    # Seed customer-facing conversation with the tenant's greeting (W-02 welcome_message).
    db.add(Message(
        id=_uuid.uuid4(),
        tenant_id=tenant_id,
        ticket_id=ticket.id,
        sender=MessageSender.AI,
        msg_type=MessageType.TEXT,
        content=greeting,
        created_at=datetime.now(timezone.utc),
    ))

    await db.commit()
    await manager.broadcast(tenant_id, "ticket.created", {"ticket_id": str(ticket.id)})

    return {
        "room_id": room_id,
        "ticket_id": str(ticket.id),
        "status": ticket.status,
        "room_url": f"/chat/{room_id}",
        "tenant_slug": tenant.slug,
    }


@router.get("/public/rooms/{room_id}", tags=["Public"])
@limiter.limit(PUBLIC_READ_LIMIT)
async def get_public_room(request: Request, room_id: str, db: AsyncSession = Depends(get_db)):
    ticket = await _get_ticket_by_room(room_id, db)

    customer_result = await db.execute(
        select(Customer).where(Customer.id == ticket.customer_id)
    )
    customer = customer_result.scalar_one_or_none()
    tenant_result = await db.execute(select(Tenant.name, Tenant.slug).where(Tenant.id == ticket.tenant_id))
    tenant_row = tenant_result.one_or_none()

    return {
        "room_id": room_id,
        "ticket_id": str(ticket.id),
        "status": ticket.status,
        "subject": ticket.subject,
        "created_at": ticket.created_at,
        "is_resolved": ticket.status == TicketStatus.CLOSED,
        "customer": {
            "name": customer.full_name if customer else "Web Visitor",
            "email": customer.email if customer else None,
        },
        "tenant": {
            "name": tenant_row.name if tenant_row else None,
            "slug": tenant_row.slug if tenant_row else None,
        },
    }


@router.get("/public/rooms/{room_id}/messages", tags=["Public"])
@limiter.limit(PUBLIC_READ_LIMIT)
async def get_public_room_messages(request: Request, room_id: str, db: AsyncSession = Depends(get_db)):
    ticket = await _get_ticket_by_room(room_id, db)

    result = await db.execute(
        select(Message)
        .where(Message.ticket_id == ticket.id)
        .order_by(Message.created_at)
    )
    messages = result.scalars().all()

    return [
        {
            "id": str(msg.id),
            "sender": msg.sender,
            "msg_type": msg.msg_type,
            "content": msg.content,
            "created_at": msg.created_at,
        }
        for msg in messages
        if msg.sender != MessageSender.SYSTEM
    ]


@router.post("/public/rooms/{room_id}/chat", tags=["Public"])
@limiter.limit(PUBLIC_AI_LIMIT)
async def public_room_chat(
    request: Request,
    room_id: str,
    body: PublicRoomChatRequest,
    bg: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    ticket = await _get_ticket_by_room(room_id, db)

    if ticket.status == TicketStatus.CLOSED:
        raise HTTPException(status_code=409, detail="This chat room is closed because the ticket is resolved")

    text = (body.message or "").strip()
    has_image = bool(body.image_base64)
    if not text and not has_image:
        raise HTTPException(status_code=400, detail="Message or image is required")

    ticket_id = ticket.id
    tenant_id = ticket.tenant_id
    status_before = ticket.status

    customer_content = text if text else "[Image attached by customer]"
    customer_msg_type = MessageType.IMAGE if has_image else MessageType.TEXT

    # W-07: conversation so far, read BEFORE adding the new message (no duplicate turn, no SYSTEM notes)
    history = await _room_history(ticket_id, db)

    db.add(Message(
        id=_uuid.uuid4(),
        tenant_id=tenant_id,
        ticket_id=ticket_id,
        sender=MessageSender.CUSTOMER,
        msg_type=customer_msg_type,
        content=customer_content,
        created_at=datetime.now(timezone.utc),
    ))
    # W-05/W-06: persist the customer's message now and release the DB connection
    # before the (slow) LLM calls; the message is immediately visible to polling clients.
    await db.commit()
    await manager.broadcast(tenant_id, "message.new", {"ticket_id": str(ticket_id)})

    # If already escalated, queue customer updates for human team without AI auto-replies.
    if status_before == TicketStatus.ESCALATED:
        return {
            "status": status_before,
            "mode": "human_support",
            "response": "Your message has been added. A human support specialist will reply in this room.",
        }

    ai_input = text if text else "I attached an image, can you help me with it?"
    if has_image:
        ai_input += "\n\n[Customer included an image attachment in this turn.]"

    t0 = time.time()
    ai_result = await ai_service.chat(
        message=ai_input,
        tenant_id=str(tenant_id),
        ticket_id=str(ticket_id),
        history=history,
    )
    latency_ms = int((time.time() - t0) * 1000)

    # Second short transaction: save the reply + AI log, advance status without clobbering
    # a concurrent change (e.g. escalated/closed by an agent meanwhile).
    reply_text = ai_result.get("response", "")
    if reply_text:
        db.add(Message(
            id=_uuid.uuid4(),
            tenant_id=tenant_id,
            ticket_id=ticket_id,
            sender=MessageSender.AI,
            msg_type=MessageType.TEXT,
            content=reply_text,
            created_at=datetime.now(timezone.utc),
        ))
    # W-03: record intent/sentiment so escalation scoring has real data
    db.add(AILog(
        tenant_id=tenant_id,
        ticket_id=ticket_id,
        intent=ai_result.get("intent"),
        sentiment=ai_result.get("sentiment"),
        response=reply_text,
        latency_ms=latency_ms,
    ))
    # Keep active while unresolved; AI response implies waiting on customer follow-up.
    await db.execute(
        update(Ticket)
        .where(Ticket.id == ticket_id, Ticket.status.in_([TicketStatus.OPEN, TicketStatus.AI_DRAFTED]))
        .values(status=TicketStatus.WAITING_CUSTOMER)
    )
    await db.commit()
    status_res = await db.execute(select(Ticket.status).where(Ticket.id == ticket_id))
    current_status = status_res.scalar_one_or_none() or status_before
    await db.commit()

    await manager.broadcast(tenant_id, "message.new", {"ticket_id": str(ticket_id)})
    # W-03: re-score frustration and auto-escalate per tenant policy
    bg.add_task(escalation_service.evaluate, str(ticket_id), str(tenant_id))

    return {
        "status": current_status,
        "mode": "ai",
        "response": reply_text,
        "intent": ai_result.get("intent"),
        "sentiment": ai_result.get("sentiment"),
    }


@router.post("/public/rooms/{room_id}/connect-human", tags=["Public"])
@limiter.limit(PUBLIC_WRITE_LIMIT)
async def connect_public_room_to_human(request: Request, room_id: str, db: AsyncSession = Depends(get_db)):
    ticket = await _get_ticket_by_room(room_id, db)

    if ticket.status == TicketStatus.CLOSED:
        raise HTTPException(status_code=409, detail="Ticket is already resolved")

    # W-09: conditional update so a concurrent close/escalation is never overwritten
    changed = await db.execute(
        update(Ticket)
        .where(
            Ticket.id == ticket.id,
            Ticket.status.notin_([TicketStatus.ESCALATED, TicketStatus.CLOSED]),
        )
        .values(status=TicketStatus.ESCALATED)
        .execution_options(synchronize_session=False)
    )
    if changed.rowcount:
        db.add(Message(
            id=_uuid.uuid4(),
            tenant_id=ticket.tenant_id,
            ticket_id=ticket.id,
            sender=MessageSender.SYSTEM,
            msg_type=MessageType.TEXT,
            content=(
                "[Human support requested]\n"
                "Customer requested a specialist handoff. Keep this room active until ticket resolution."
            ),
            created_at=datetime.now(timezone.utc),
        ))

    await db.commit()
    current_status = (await db.execute(select(Ticket.status).where(Ticket.id == ticket.id))).scalar_one()
    if current_status == TicketStatus.CLOSED:
        raise HTTPException(status_code=409, detail="Ticket is already resolved")
    await manager.broadcast(ticket.tenant_id, "ticket.updated", {"ticket_id": str(ticket.id), "status": current_status})
    if changed.rowcount:
        await manager.broadcast(ticket.tenant_id, "ticket.escalated", {"ticket_id": str(ticket.id)})

    return {
        "status": current_status,
        "message": "You are now connected to human support. This room remains active until the ticket is resolved.",
    }


@router.post("/public/rooms/{room_id}/leave", tags=["Public"])
@limiter.limit(PUBLIC_WRITE_LIMIT)
async def leave_public_room(
    request: Request,
    room_id: str,
    body: Optional[PublicRoomLeaveRequest] = None,
    db: AsyncSession = Depends(get_db),
):
    ticket = await _get_ticket_by_room(room_id, db)

    if ticket.status != TicketStatus.CLOSED:
        reason = (body.reason if body and body.reason else "left_without_notice").strip()
        db.add(Message(
            id=_uuid.uuid4(),
            tenant_id=ticket.tenant_id,
            ticket_id=ticket.id,
            sender=MessageSender.SYSTEM,
            msg_type=MessageType.TEXT,
            content=(
                "[Customer left room]\n"
                f"Reason: {reason}\n"
                "Room remains active for follow-up until ticket is resolved."
            ),
            created_at=datetime.now(timezone.utc),
        ))
        await db.commit()

    return {
        "status": ticket.status,
        "message": "Room remains active until ticket resolution.",
    }


class IngestRequest(BaseModel):
    text: str
    source_type: str = "knowledge_base"
    source_id: Optional[str] = None


@router.post("/chat")
async def chat(
    body: ChatRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await ai_service.chat(
        message=body.message,
        tenant_id=str(current_user.tenant_id),
        ticket_id=str(body.ticket_id) if body.ticket_id else None,
    )
    return result


@router.post("/ingest")
async def ingest_knowledge(
    body: IngestRequest,
    current_user: User = Depends(require_supervisor),
):
    count = await rag_service.ingest_text(
        text=body.text,
        tenant_id=str(current_user.tenant_id),
        source_type=body.source_type,
        source_id=body.source_id or "manual",
    )
    return {"chunks_indexed": count}


@router.post("/transcribe")
async def transcribe_audio(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    content = await read_upload_limited(file, AUDIO_TYPES)
    transcript = await ai_service.transcribe_audio_bytes(content, file.filename or "audio.wav")
    return {"transcript": transcript}


@router.post("/ocr")
async def ocr_image(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    content = await read_upload_limited(file, IMAGE_TYPES)
    text = await ai_service.ocr_image_bytes(content)
    return {"text": text}
