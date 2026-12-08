"""
Upload size / type limits (S-12).
"""

from typing import Iterable

from fastapi import HTTPException, UploadFile

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
# base64 of 10 MB is ~13.4M chars; allow some slack for a "data:...;base64," prefix
MAX_BASE64_CHARS = 14_000_000
_CHUNK = 1024 * 1024

AUDIO_TYPES = ("audio/",)
IMAGE_TYPES = ("image/",)


def _type_ok(content_type: str, allowed_prefixes: Iterable[str]) -> bool:
    ct = (content_type or "").split(";")[0].strip().lower()
    return any(ct.startswith(p) for p in allowed_prefixes)


async def read_upload_limited(
    file: UploadFile,
    allowed_prefixes: Iterable[str],
    max_bytes: int = MAX_UPLOAD_BYTES,
) -> bytes:
    """
    Read an UploadFile, rejecting wrong MIME types (415) and anything larger than
    max_bytes (413) without buffering more than max_bytes + 1 chunk in memory.
    """
    if not _type_ok(file.content_type or "", allowed_prefixes):
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported file type '{file.content_type}'. Allowed: {', '.join(allowed_prefixes)}*",
        )
    size = getattr(file, "size", None)
    if size is not None and size > max_bytes:
        raise HTTPException(status_code=413, detail=f"File too large (max {max_bytes // (1024 * 1024)} MB)")

    buf = bytearray()
    while True:
        chunk = await file.read(_CHUNK)
        if not chunk:
            break
        buf.extend(chunk)
        if len(buf) > max_bytes:
            raise HTTPException(status_code=413, detail=f"File too large (max {max_bytes // (1024 * 1024)} MB)")
    if not buf:
        raise HTTPException(status_code=400, detail="Empty file")
    return bytes(buf)
