import hashlib
import hmac
import secrets

import bcrypt

from .config import get_settings

# Verified against when an email is unknown, so response time does not reveal which emails exist.
_DUMMY_HASH = bcrypt.hashpw(b"timing-equalisation", bcrypt.gensalt(rounds=10)).decode()


def hash_password(password: str, rounds: int = 12) -> str:
    return bcrypt.hashpw(password.encode()[:72], bcrypt.gensalt(rounds=rounds)).decode()


def verify_password(password: str, hashed: str | None) -> bool:
    try:
        return bcrypt.checkpw(password.encode()[:72], (hashed or _DUMMY_HASH).encode()) and hashed is not None
    except ValueError:
        return False


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Session tokens are random 256-bit values, so a plain SHA-256 of them is enough for storage."""
    return hashlib.sha256(token.encode()).hexdigest()


def hash_code(code: str) -> str:
    """Deal codes are short, so they are keyed with a server-side pepper (HMAC) before storage."""
    return hmac.new(get_settings().code_pepper.encode(), code.strip().upper().encode(), hashlib.sha256).hexdigest()
