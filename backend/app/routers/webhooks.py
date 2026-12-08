from fastapi import APIRouter, Request, HTTPException, Depends, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models.customer import Customer
from app.models.tenant import Tenant
from app.core.webhook_signatures import verify_hex_hmac, verify_shopify, verify_hubspot_v3
from app.core.websocket import manager
from app.config import settings
from app.services.crm_service import CRMService
import structlog
import uuid

log = structlog.get_logger()
router = APIRouter()
crm_service = CRMService()

SECRETS = {
    "zoho": settings.ZOHO_WEBHOOK_SECRET,
    "hubspot": settings.HUBSPOT_WEBHOOK_SECRET,
    "shopify": settings.SHOPIFY_WEBHOOK_SECRET,
    "generic": settings.GENERIC_WEBHOOK_SECRET,
}


def _verify(crm: str, request: Request, body: bytes, secret: str) -> bool:
    """Provider-specific signature check (S-05)."""
    h = request.headers
    if crm == "shopify":
        return verify_shopify(body, secret, h.get("x-shopify-hmac-sha256", ""))
    if crm == "hubspot":
        # HubSpot signs the public URL it called; behind a proxy set WEBHOOK_PUBLIC_BASE_URL.
        base = settings.WEBHOOK_PUBLIC_BASE_URL.rstrip("/")
        uri = f"{base}{request.url.path}" if base else str(request.url)
        if base and request.url.query:
            uri += f"?{request.url.query}"
        return verify_hubspot_v3(
            secret,
            request.method,
            uri,
            body,
            h.get("x-hubspot-signature-v3", ""),
            h.get("x-hubspot-request-timestamp", ""),
        )
    if crm == "zoho":
        return verify_hex_hmac(body, secret, h.get("x-zoho-signature", ""))
    return verify_hex_hmac(body, secret, h.get("x-webhook-signature", ""))


async def _validate_and_route(
    crm: str,
    request: Request,
    tenant_id: uuid.UUID,
    db: AsyncSession,
    bg: BackgroundTasks,
):
    body = await request.body()
    secret = SECRETS.get(crm, "")
    # Fail closed: an unconfigured secret means the webhook is not enabled.
    if not secret:
        log.warning("Webhook rejected: no secret configured", crm=crm, tenant_id=str(tenant_id))
        raise HTTPException(status_code=401, detail="Webhook not configured")
    if not _verify(crm, request, body, secret):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    tenant_res = await db.execute(select(Tenant.id).where(Tenant.id == tenant_id))
    if tenant_res.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Tenant not found")

    payload = await request.json()
    bg.add_task(crm_service.process_event, crm, payload, tenant_id, db)
    event = payload.get("event") if isinstance(payload, dict) else None  # HubSpot sends a list
    await manager.broadcast(tenant_id, "crm.event", {"crm": crm, "event": event})
    return {"status": "accepted"}


@router.post("/zoho/{tenant_id}")
async def zoho_webhook(
    tenant_id: uuid.UUID,
    request: Request,
    bg: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    # Header: X-Zoho-Signature = hex HMAC-SHA256(ZOHO_WEBHOOK_SECRET, raw body)
    return await _validate_and_route("zoho", request, tenant_id, db, bg)


@router.post("/hubspot/{tenant_id}")
async def hubspot_webhook(
    tenant_id: uuid.UUID,
    request: Request,
    bg: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    # Headers: X-HubSpot-Signature-v3 + X-HubSpot-Request-Timestamp (HubSpot app client secret)
    return await _validate_and_route("hubspot", request, tenant_id, db, bg)


@router.post("/shopify/{tenant_id}")
async def shopify_webhook(
    tenant_id: uuid.UUID,
    request: Request,
    bg: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    # Header: X-Shopify-Hmac-Sha256 = base64 HMAC-SHA256(SHOPIFY_WEBHOOK_SECRET, raw body)
    return await _validate_and_route("shopify", request, tenant_id, db, bg)


@router.post("/generic/{tenant_id}")
async def generic_webhook(
    tenant_id: uuid.UUID,
    request: Request,
    bg: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    # Header: X-Webhook-Signature: sha256=<hex HMAC-SHA256(GENERIC_WEBHOOK_SECRET, raw body)>
    return await _validate_and_route("generic", request, tenant_id, db, bg)
