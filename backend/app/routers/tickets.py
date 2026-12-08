import uuid
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update, or_
from app.database import get_db, AsyncSessionLocal
from app.models.user import User, UserRole
from app.models.ticket import Ticket, TicketStatus
from app.models.message import Message, MessageSender, MessageType
from app.models.customer import Customer
from app.schemas.ticket import (
    TicketCreate, TicketUpdate, TicketOut, PublicTicketOut,
    MessageCreate, PublicMessageCreate, MessageOut,
)
from app.core.permissions import require_staff, ticket_update_denial
from app.core.uploads import read_upload_limited, AUDIO_TYPES, IMAGE_TYPES
from app.core.rate_limit import limiter, PUBLIC_READ_LIMIT, PUBLIC_WRITE_LIMIT
from app.core.websocket import manager
from app.services.ai_service import AIService
from app.services.escalation_service import EscalationService
from app.services.tenant_policy import load_tenant_policy
from app.services.quota import consume_ticket_quota

try:
    import structlog
    log = structlog.get_logger()
except ImportError:
    import logging
    log = logging.getLogger(__name__)
router = APIRouter()
ai_service = AIService()
escalation_service = EscalationService()


ASSIGNABLE_ROLES = (UserRole.AGENT, UserRole.MANAGER, UserRole.OWNER, UserRole.TENANT_ADMIN)


async def _ensure_customer_in_tenant(customer_id: uuid.UUID, tenant_id: uuid.UUID, db: AsyncSession):
    """S-09: a ticket may only reference a customer of the same tenant."""
    res = await db.execute(
        select(Customer.id).where(Customer.id == customer_id, Customer.tenant_id == tenant_id)
    )
    if res.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Customer not found")


async def _ensure_assignee_in_tenant(user_id: uuid.UUID, tenant_id: uuid.UUID, db: AsyncSession):
    """S-09: tickets may only be assigned to active staff of the same tenant."""
    res = await db.execute(
        select(User.id).where(
            User.id == user_id,
            User.tenant_id == tenant_id,
            User.is_active == True,  # noqa: E712
            User.role.in_(ASSIGNABLE_ROLES),
        )
    )
    if res.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Assignee not found")


async def _get_tenant_ticket(ticket_id: uuid.UUID, tenant_id: uuid.UUID, db: AsyncSession) -> Ticket:
    result = await db.execute(
        select(Ticket).where(Ticket.id == ticket_id, Ticket.tenant_id == tenant_id)
    )
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    return ticket


async def _draft_then_evaluate(ticket_id: str, tenant_id: str, content: str):
    """
    Background task for every customer message:
      1. generate the AI draft if the tenant's auto_draft_enabled policy is on (W-02),
         otherwise just record intent/sentiment — either way this message's sentiment
         lands in AILog first;
      2. only then re-score escalation (W-04), which applies the tenant's threshold and
         auto_escalate_enabled policy.
    """
    try:
        async with AsyncSessionLocal() as db:
            policy = await load_tenant_policy(db, tenant_id)
        if policy.auto_draft_enabled:
            await ai_service.generate_draft(ticket_id, tenant_id, content)
        else:
            await ai_service.log_analysis(ticket_id, tenant_id, content)
    except Exception as exc:
        log.error("AI draft/analysis failed", ticket_id=ticket_id, error=str(exc))
    await escalation_service.evaluate(ticket_id, tenant_id)


@router.post("/", response_model=TicketOut, status_code=201)
async def create_ticket(
    body: TicketCreate,
    bg: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_staff),
):
    await _ensure_customer_in_tenant(body.customer_id, current_user.tenant_id, db)
    # D-02: atomic check-and-increment of the plan's ticket quota (402 when exhausted)
    await consume_ticket_quota(db, current_user.tenant_id)

    ticket_id = uuid.uuid4()
    ticket = Ticket(
        id=ticket_id,
        tenant_id=current_user.tenant_id,
        customer_id=body.customer_id,
        subject=body.subject,
        channel=body.channel,
    )
    db.add(ticket)

    if body.initial_message:
        msg = Message(
            tenant_id=current_user.tenant_id,
            ticket_id=ticket_id,
            sender=MessageSender.CUSTOMER,
            msg_type=MessageType.TEXT,
            content=body.initial_message,
        )
        db.add(msg)

    await db.commit()
    await db.refresh(ticket)

    # Trigger AI draft generation in background
    if body.initial_message:
        bg.add_task(_draft_then_evaluate, str(ticket.id), str(current_user.tenant_id), body.initial_message)

    await manager.broadcast(current_user.tenant_id, "ticket.created", {"ticket_id": str(ticket.id)})
    return ticket


@router.get("/", response_model=List[TicketOut])
async def list_tickets(
    status: Optional[TicketStatus] = None,
    q: Optional[str] = None,
    customer_id: Optional[uuid.UUID] = None,
    skip: int = 0,
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_staff),
):
    stmt = select(Ticket).where(Ticket.tenant_id == current_user.tenant_id)
    if status:
        stmt = stmt.where(Ticket.status == status)
    if customer_id:
        stmt = stmt.where(Ticket.customer_id == customer_id)
    term = (q or "").strip()
    if term:
        # Case-insensitive match on subject OR customer name (customer joined in the same tenant)
        escaped = term.replace("!", "!!").replace("%", "!%").replace("_", "!_")
        pattern = f"%{escaped}%"
        stmt = stmt.outerjoin(
            Customer,
            (Customer.id == Ticket.customer_id) & (Customer.tenant_id == current_user.tenant_id),
        ).where(
            or_(
                Ticket.subject.ilike(pattern, escape="!"),
                Customer.full_name.ilike(pattern, escape="!"),
            )
        )
    stmt = stmt.offset(skip).limit(limit).order_by(Ticket.created_at.desc())
    result = await db.execute(stmt)
    return result.scalars().all()


@router.get("/{ticket_id}", response_model=TicketOut)
async def get_ticket(
    ticket_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_staff),
):
    result = await db.execute(
        select(Ticket).where(Ticket.id == ticket_id, Ticket.tenant_id == current_user.tenant_id)
    )
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    return ticket


@router.patch("/{ticket_id}", response_model=TicketOut)
async def update_ticket(
    ticket_id: uuid.UUID,
    body: TicketUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_staff),
):
    result = await db.execute(
        select(Ticket).where(Ticket.id == ticket_id, Ticket.tenant_id == current_user.tenant_id)
    )
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    updates = body.model_dump(exclude_unset=True)

    # S-10: role-based rules (agents can't reassign, reopen, or set OPEN/AI_DRAFTED)
    denial = ticket_update_denial(current_user.role, ticket.status, updates)
    if denial:
        raise HTTPException(status_code=403, detail=denial)
    if updates.get("assigned_agent_id") is not None:
        await _ensure_assignee_in_tenant(updates["assigned_agent_id"], current_user.tenant_id, db)
    if "status" in updates and updates["status"] is None:
        updates.pop("status")  # status is not nullable

    current_status = ticket.status
    new_status = updates.get("status")
    if new_status is not None and new_status != current_status:
        if new_status == TicketStatus.CLOSED:
            updates["closed_at"] = datetime.now(timezone.utc)
        elif current_status == TicketStatus.CLOSED:
            updates["closed_at"] = None

    if updates:
        # W-09: only apply if nobody changed the status since we read it
        result = await db.execute(
            update(Ticket)
            .where(
                Ticket.id == ticket_id,
                Ticket.tenant_id == current_user.tenant_id,
                Ticket.status == current_status,
            )
            .values(**updates)
            .execution_options(synchronize_session=False)
        )
        if result.rowcount == 0:
            await db.rollback()
            raise HTTPException(status_code=409, detail="Ticket status changed meanwhile; reload and retry")
    await db.commit()
    await db.refresh(ticket)
    await manager.broadcast(current_user.tenant_id, "ticket.updated", {"ticket_id": str(ticket.id), "status": ticket.status})
    return ticket


@router.post("/{ticket_id}/messages", response_model=MessageOut, status_code=201)
async def add_message(
    ticket_id: uuid.UUID,
    body: MessageCreate,
    bg: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_staff),
):
    result = await db.execute(
        select(Ticket).where(Ticket.id == ticket_id, Ticket.tenant_id == current_user.tenant_id)
    )
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    msg = Message(
        tenant_id=current_user.tenant_id,
        ticket_id=ticket_id,
        sender=MessageSender(body.sender),
        msg_type=body.msg_type,
        content=body.content,
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)

    # Re-score escalation and re-generate draft after each customer message
    if body.sender == "customer":
        bg.add_task(_draft_then_evaluate, str(ticket.id), str(current_user.tenant_id), body.content)

    await manager.broadcast(current_user.tenant_id, "message.new", {"ticket_id": str(ticket_id)})
    return msg


@router.post("/{ticket_id}/audio", status_code=202)
async def upload_audio(
    ticket_id: uuid.UUID,
    bg: BackgroundTasks,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_staff),
):
    await _get_tenant_ticket(ticket_id, current_user.tenant_id, db)
    content = await read_upload_limited(file, AUDIO_TYPES)
    filename = file.filename or "audio.mp3"
    bg.add_task(ai_service.process_audio, str(ticket_id), str(current_user.tenant_id), content, filename)
    return {"status": "processing"}


@router.post("/{ticket_id}/image", status_code=202)
async def upload_image(
    ticket_id: uuid.UUID,
    bg: BackgroundTasks,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_staff),
):
    await _get_tenant_ticket(ticket_id, current_user.tenant_id, db)
    content = await read_upload_limited(file, IMAGE_TYPES)
    bg.add_task(ai_service.process_image, str(ticket_id), str(current_user.tenant_id), content)
    return {"status": "processing"}


@router.get("/{ticket_id}/messages", response_model=List[MessageOut])
async def get_messages(
    ticket_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_staff),
):
    result = await db.execute(
        select(Message).where(Message.ticket_id == ticket_id, Message.tenant_id == current_user.tenant_id)
        .order_by(Message.created_at)
    )
    return result.scalars().all()


# ============= PUBLIC ENDPOINTS (share token access) =============


@router.get("/shared/{share_token}", response_model=PublicTicketOut)
@limiter.limit(PUBLIC_READ_LIMIT)
async def get_ticket_by_share_token(
    request: Request,
    share_token: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Public endpoint: Access ticket via share token (no authentication required)
    Used for customer access via email link
    """
    result = await db.execute(
        select(Ticket).where(Ticket.share_token == share_token)
    )
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found or link is invalid")
    return ticket


@router.get("/shared/{share_token}/messages", response_model=List[MessageOut])
@limiter.limit(PUBLIC_READ_LIMIT)
async def get_messages_by_share_token(
    request: Request,
    share_token: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Public endpoint: Get ticket messages via share token
    """
    # First get the ticket
    result = await db.execute(
        select(Ticket).where(Ticket.share_token == share_token)
    )
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found or link is invalid")

    # Get messages (internal SYSTEM notes are never shown to customers)
    messages_result = await db.execute(
        select(Message).where(
            Message.ticket_id == ticket.id,
            Message.sender != MessageSender.SYSTEM,
        )
        .order_by(Message.created_at)
    )
    return messages_result.scalars().all()


@router.post("/shared/{share_token}/messages", response_model=MessageOut, status_code=201)
@limiter.limit(PUBLIC_WRITE_LIMIT)
async def add_message_by_share_token(
    request: Request,
    share_token: str,
    body: PublicMessageCreate,
    bg: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    """
    Public endpoint: Customer adds message via share token
    """
    # Get the ticket
    result = await db.execute(
        select(Ticket).where(Ticket.share_token == share_token)
    )
    ticket = result.scalar_one_or_none()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found or link is invalid")

    if ticket.status == TicketStatus.CLOSED:
        raise HTTPException(status_code=400, detail="Cannot add messages to closed ticket")

    # Add message
    msg = Message(
        tenant_id=ticket.tenant_id,
        ticket_id=ticket.id,
        sender=MessageSender.CUSTOMER,
        msg_type=MessageType.TEXT,
        content=body.content,
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)

    # Notify the team via WebSocket
    await manager.broadcast(ticket.tenant_id, "message.new", {"ticket_id": str(ticket.id)})

    # W-03: customer messages via the share link feed the draft + escalation engine too
    bg.add_task(_draft_then_evaluate, str(ticket.id), str(ticket.tenant_id), body.content)

    return msg
