import hmac
import hashlib
import uuid
import bcrypt as _bcrypt
from datetime import datetime, timedelta, timezone
from typing import Optional
import jwt
from jwt import PyJWTError as JWTError
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.config import settings
from app.database import get_db
from app.models.user import User, UserRole
from app.models.tenant import Tenant

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


# ── Password helpers (direct bcrypt — compatible with bcrypt 4.x / 5.x) ─────
def hash_password(password: str) -> str:
    return _bcrypt.hashpw(password.encode(), _bcrypt.gensalt(rounds=12)).decode()


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return _bcrypt.checkpw(plain.encode(), hashed.encode())
    except Exception:
        return False


# ── JWT ──────────────────────────────────────────────────────────────────────
def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )


# ── Dependency: current user ─────────────────────────────────────────────────
async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    payload = decode_token(token)
    user_id: str = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid token payload")

    result = await db.execute(select(User).where(User.id == uuid.UUID(user_id)))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive")
    await ensure_tenant_active(user, db)
    return user


async def ensure_tenant_active(user: User, db: AsyncSession) -> None:
    """
    Reject users whose tenant has been deactivated (403).
    Platform admins are not bound to a tenant, so they are never blocked here.
    """
    if user.role == UserRole.ADMIN or user.tenant_id is None:
        return
    result = await db.execute(select(Tenant.is_active).where(Tenant.id == user.tenant_id))
    tenant_active = result.scalar_one_or_none()
    if tenant_active is False or tenant_active is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Organization account is inactive")


def get_tenant_id(current_user: User = Depends(get_current_user)) -> uuid.UUID:
    return current_user.tenant_id


# ── HMAC webhook signature verification ─────────────────────────────────────
# Kept for backward compatibility; provider-specific verifiers live in app.core.webhook_signatures.
def verify_hmac_signature(payload: bytes, secret: str, signature: str) -> bool:
    from app.core.webhook_signatures import verify_hex_hmac
    return verify_hex_hmac(payload, secret, signature)
