import asyncio
import uuid
import json
import logging
from typing import Dict, List, Optional, Set
from fastapi import WebSocket
from app.config import settings

log = logging.getLogger(__name__)

# Redis pub/sub channel used to fan broadcasts out to every worker process (I-03)
BROADCAST_CHANNEL = "clario:ws:broadcast"


class ConnectionManager:
    """Manages per-tenant WebSocket connections and tracks active customer sessions."""

    def __init__(self):
        # tenant_id -> list of active WebSocket connections
        self._connections: Dict[str, List[WebSocket]] = {}
        # Track active customer sessions by ticket_id
        # ticket_id -> set of customer_ids actively viewing the ticket
        self._active_customers: Dict[str, Set[str]] = {}
        # Map websocket to metadata (for cleanup)
        self._websocket_metadata: Dict[WebSocket, Dict[str, str]] = {}
        # Redis fan-out state
        self._redis = None
        self._listener_task: Optional[asyncio.Task] = None
        self._listening = False
        self._publish_down_until = 0.0  # skip Redis publishes briefly after a failure

    # ── Redis fan-out ────────────────────────────────────────────────────────
    def _get_redis(self):
        if self._redis is None:
            import redis.asyncio as aioredis
            self._redis = aioredis.from_url(settings.REDIS_URL, socket_connect_timeout=3)
        return self._redis

    async def start(self):
        """Start the Redis subscriber for this worker (call from the app lifespan)."""
        if self._listener_task is None or self._listener_task.done():
            self._listener_task = asyncio.create_task(self._listen())

    async def stop(self):
        if self._listener_task is not None:
            self._listener_task.cancel()
            try:
                await self._listener_task
            except (asyncio.CancelledError, Exception):
                pass
            self._listener_task = None
        self._listening = False
        if self._redis is not None:
            try:
                await self._redis.aclose()
            except Exception:
                pass
            self._redis = None

    async def _listen(self):
        """Subscribe to the broadcast channel and deliver to local sockets; reconnects on error."""
        while True:
            pubsub = None
            try:
                pubsub = self._get_redis().pubsub()
                await pubsub.subscribe(BROADCAST_CHANNEL)
                self._listening = True
                log.info("WebSocket fan-out subscribed to Redis channel %s", BROADCAST_CHANNEL)
                async for msg in pubsub.listen():
                    if msg.get("type") != "message":
                        continue
                    try:
                        envelope = json.loads(msg["data"])
                        await self._deliver_local(envelope["tenant_id"], envelope["payload"])
                    except Exception as exc:
                        log.warning("Bad broadcast envelope: %s", exc)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                log.warning("Redis fan-out listener error, retrying in 2s: %s", exc)
            finally:
                self._listening = False
                if pubsub is not None:
                    try:
                        await pubsub.aclose()
                    except Exception:
                        pass
            await asyncio.sleep(2)

    async def connect(self, websocket: WebSocket, tenant_id: uuid.UUID, customer_id: Optional[uuid.UUID] = None, ticket_id: Optional[uuid.UUID] = None):
        await websocket.accept()
        key = str(tenant_id)
        self._connections.setdefault(key, []).append(websocket)

        # Track metadata for this connection
        metadata = {"tenant_id": key}
        if customer_id:
            metadata["customer_id"] = str(customer_id)
        if ticket_id:
            metadata["ticket_id"] = str(ticket_id)
            # Track active customer viewing this ticket
            if customer_id:
                ticket_key = str(ticket_id)
                self._active_customers.setdefault(ticket_key, set()).add(str(customer_id))

        self._websocket_metadata[websocket] = metadata

    def disconnect(self, websocket: WebSocket, tenant_id: uuid.UUID):
        key = str(tenant_id)
        conns = self._connections.get(key, [])
        if websocket in conns:
            conns.remove(websocket)

        # Clean up active customer tracking
        if websocket in self._websocket_metadata:
            metadata = self._websocket_metadata[websocket]
            ticket_id = metadata.get("ticket_id")
            customer_id = metadata.get("customer_id")

            if ticket_id and customer_id:
                if ticket_id in self._active_customers:
                    self._active_customers[ticket_id].discard(customer_id)
                    if not self._active_customers[ticket_id]:
                        del self._active_customers[ticket_id]

            del self._websocket_metadata[websocket]

    def is_customer_active(self, ticket_id: uuid.UUID, customer_id: uuid.UUID) -> bool:
        """Check if a customer is actively viewing a specific ticket"""
        ticket_key = str(ticket_id)
        customer_key = str(customer_id)
        return customer_key in self._active_customers.get(ticket_key, set())

    async def broadcast(self, tenant_id: uuid.UUID, event_type: str, data: dict):
        """
        Push a JSON event to all connections for a tenant, across all worker processes.
        Publishes to Redis; every worker's listener delivers to its own sockets.
        Falls back to local-only delivery if Redis is unavailable.
        """
        payload = json.dumps({"event": event_type, "data": data}, default=str)
        key = str(tenant_id)
        loop = asyncio.get_running_loop()
        if loop.time() >= self._publish_down_until:
            try:
                envelope = json.dumps({"tenant_id": key, "payload": payload})
                await self._get_redis().publish(BROADCAST_CHANNEL, envelope)
                if self._listening or self._listener_task is None:
                    # Delivered by our own listener (or we are a non-web process with no sockets).
                    return
            except Exception as exc:
                self._publish_down_until = loop.time() + 15
                log.warning("Redis publish failed, delivering locally only: %s", exc)
        await self._deliver_local(key, payload)

    async def _deliver_local(self, tenant_key: str, payload: str):
        dead = []
        for ws in list(self._connections.get(tenant_key, [])):
            try:
                await ws.send_text(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws, uuid.UUID(tenant_key))

    async def send_to_customer(self, ticket_id: uuid.UUID, customer_id: uuid.UUID, event_type: str, data: dict):
        """Send a message to a specific customer viewing a ticket"""
        payload = json.dumps({"event": event_type, "data": data})
        ticket_key = str(ticket_id)
        customer_key = str(customer_id)

        # Snapshot: the dict can change while we await send_text (W-10)
        for ws, metadata in list(self._websocket_metadata.items()):
            if metadata.get("ticket_id") == ticket_key and metadata.get("customer_id") == customer_key:
                try:
                    await ws.send_text(payload)
                except Exception:
                    # Connection is dead, will be cleaned up later
                    pass


manager = ConnectionManager()
