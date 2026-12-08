"""
Per-provider webhook signature verifiers (S-05). Pure functions, no I/O.

- Shopify: X-Shopify-Hmac-Sha256 = base64(HMAC-SHA256(secret, raw_body))
- HubSpot v3: X-HubSpot-Signature-v3 = base64(HMAC-SHA256(client_secret,
      method + uri + raw_body + timestamp)), with X-HubSpot-Request-Timestamp (ms)
      rejected when older than 5 minutes.
- Generic / Zoho: hex HMAC-SHA256 of the raw body, optionally prefixed "sha256=".
  (Zoho CRM has no single documented body-HMAC scheme we can rely on, so Zoho
  keeps this generic scheme; configure the Zoho workflow to send it.)
"""

import base64
import hashlib
import hmac
import time
from typing import Optional

HUBSPOT_MAX_AGE_SECONDS = 300

# HubSpot v3: these URL-encoded characters must be decoded in the URI before signing.
_HUBSPOT_URI_DECODE = {
    "%3A": ":", "%2F": "/", "%3F": "?", "%40": "@", "%21": "!", "%24": "$",
    "%27": "'", "%28": "(", "%29": ")", "%2A": "*", "%2C": ",", "%3B": ";",
}


def _hmac_sha256(secret: str, payload: bytes) -> bytes:
    return hmac.new(secret.encode(), payload, hashlib.sha256).digest()


def verify_hex_hmac(body: bytes, secret: str, signature: str) -> bool:
    if not secret or not signature:
        return False
    expected = _hmac_sha256(secret, body).hex()
    return hmac.compare_digest(expected, signature.strip().removeprefix("sha256=").lower())


def verify_shopify(body: bytes, secret: str, signature: str) -> bool:
    if not secret or not signature:
        return False
    expected = base64.b64encode(_hmac_sha256(secret, body)).decode()
    return hmac.compare_digest(expected, signature.strip())


def _hubspot_normalize_uri(uri: str) -> str:
    for enc, dec in _HUBSPOT_URI_DECODE.items():
        uri = uri.replace(enc, dec).replace(enc.lower(), dec)
    return uri


def verify_hubspot_v3(
    secret: str,
    method: str,
    uri: str,
    body: bytes,
    signature: str,
    timestamp: str,
    now_ms: Optional[int] = None,
    max_age_seconds: int = HUBSPOT_MAX_AGE_SECONDS,
) -> bool:
    if not secret or not signature or not timestamp:
        return False
    try:
        ts = int(timestamp)
    except ValueError:
        return False
    now_ms = int(time.time() * 1000) if now_ms is None else now_ms
    if abs(now_ms - ts) > max_age_seconds * 1000:
        return False
    source = method.upper().encode() + _hubspot_normalize_uri(uri).encode() + body + timestamp.encode()
    expected = base64.b64encode(_hmac_sha256(secret, source)).decode()
    return hmac.compare_digest(expected, signature.strip())
