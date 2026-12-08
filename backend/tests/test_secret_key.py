import pytest

from app.config import Settings, validate_secret_key

STRONG = "x" * 48


def test_strong_key_ok():
    assert validate_secret_key(Settings(SECRET_KEY=STRONG, DEBUG=False)) is None


@pytest.mark.parametrize("key", [
    "change-me-in-production",
    "your-super-secret-key-change-in-production",
    "short",
    "",
])
def test_weak_key_refused_in_production(key):
    with pytest.raises(RuntimeError):
        validate_secret_key(Settings(SECRET_KEY=key, DEBUG=False))


def test_weak_key_only_warns_in_debug():
    msg = validate_secret_key(Settings(SECRET_KEY="change-me-in-production", DEBUG=True))
    assert msg and "DEBUG" in msg
