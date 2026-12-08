import base64
import hashlib
import hmac

from app.core.webhook_signatures import verify_hex_hmac, verify_hubspot_v3, verify_shopify

SECRET = "s3cret"
BODY = b'{"id": 1, "email": "a@b.co"}'


def _hex(body=BODY):
    return hmac.new(SECRET.encode(), body, hashlib.sha256).hexdigest()


def test_hex_hmac_accepts_plain_and_prefixed():
    sig = _hex()
    assert verify_hex_hmac(BODY, SECRET, sig)
    assert verify_hex_hmac(BODY, SECRET, "sha256=" + sig)
    assert verify_hex_hmac(BODY, SECRET, sig.upper())


def test_hex_hmac_rejects_bad_or_missing():
    assert not verify_hex_hmac(BODY, SECRET, "deadbeef")
    assert not verify_hex_hmac(BODY, SECRET, "")
    assert not verify_hex_hmac(BODY, "", "anything")
    assert not verify_hex_hmac(BODY + b" ", SECRET, _hex())


def test_shopify_base64():
    sig = base64.b64encode(hmac.new(SECRET.encode(), BODY, hashlib.sha256).digest()).decode()
    assert verify_shopify(BODY, SECRET, sig)
    # a hex digest (the old, wrong scheme) must not pass
    assert not verify_shopify(BODY, SECRET, _hex())
    assert not verify_shopify(BODY, SECRET, "")


def _hubspot_sig(method, uri, body, ts):
    src = method.encode() + uri.encode() + body + ts.encode()
    return base64.b64encode(hmac.new(SECRET.encode(), src, hashlib.sha256).digest()).decode()


def test_hubspot_v3_valid_and_uri_decoding():
    ts = "1700000000000"
    uri = "https://x.example.com/api/webhooks/hubspot/abc?a=1:2"
    sig = _hubspot_sig("POST", uri, BODY, ts)
    assert verify_hubspot_v3(SECRET, "POST", uri, BODY, sig, ts, now_ms=int(ts) + 1000)
    encoded = "https://x.example.com/api/webhooks/hubspot/abc?a=1%3A2"
    assert verify_hubspot_v3(SECRET, "post", encoded, BODY, sig, ts, now_ms=int(ts))


def test_hubspot_v3_rejects_stale_tampered_or_missing():
    ts = "1700000000000"
    uri = "https://x.example.com/api/webhooks/hubspot/abc"
    sig = _hubspot_sig("POST", uri, BODY, ts)
    assert not verify_hubspot_v3(SECRET, "POST", uri, BODY, sig, ts, now_ms=int(ts) + 301_000)
    assert not verify_hubspot_v3(SECRET, "POST", uri, BODY + b"x", sig, ts, now_ms=int(ts))
    assert not verify_hubspot_v3(SECRET, "POST", uri, BODY, sig, "not-a-number", now_ms=int(ts))
    assert not verify_hubspot_v3(SECRET, "POST", uri, BODY, "", ts, now_ms=int(ts))
