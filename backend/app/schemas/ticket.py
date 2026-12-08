from pydantic import BaseModel
from app.models.ticket import TicketStatus, TicketChannel
from app.models.message import MessageType
import uuid
from datetime import datetime
from typing import Literal, Optional


class TicketCreate(BaseModel):
    customer_id: uuid.UUID
    subject: str
    channel: TicketChannel = TicketChannel.WEB_CHAT
    initial_message: Optional[str] = None


class TicketUpdate(BaseModel):
    status: Optional[TicketStatus] = None
    assigned_agent_id: Optional[uuid.UUID] = None
    ai_draft: Optional[str] = None


class TicketOut(BaseModel):
    id: uuid.UUID
    tenant_id: uuid.UUID
    customer_id: uuid.UUID
    assigned_agent_id: Optional[uuid.UUID]
    subject: str
    status: TicketStatus
    channel: TicketChannel
    frustration_score: float
    ai_draft: Optional[str]
    share_token: Optional[str]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class PublicTicketOut(BaseModel):
    """Customer-facing ticket view for /tickets/shared/{token} — no internal fields."""
    id: uuid.UUID
    subject: str
    status: TicketStatus
    channel: TicketChannel
    created_at: datetime

    class Config:
        from_attributes = True


class MessageCreate(BaseModel):
    """Staff-authored message. "ai"/"system" senders are server-only."""
    content: str
    # "customer" is kept so staff can log a customer message received out-of-band
    # (phone/email); this is the path that triggers AI draft + escalation scoring.
    sender: Literal["agent", "customer"] = "agent"
    msg_type: MessageType = MessageType.TEXT


class PublicMessageCreate(BaseModel):
    """Customer message via share token. Sender is always forced to CUSTOMER server-side."""
    content: str
    sender: Optional[str] = None  # ignored; accepted for backward compatibility
    msg_type: Literal["text"] = "text"


class MessageOut(BaseModel):
    id: uuid.UUID
    ticket_id: uuid.UUID
    sender: str
    msg_type: str
    content: str
    transcript: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True
