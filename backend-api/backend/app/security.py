import hashlib
import hmac
import os
import secrets

import bcrypt


def hash_password(password: str) -> str:
    encoded = password.encode("utf-8")
    # bcrypt only considers the first 72 bytes. Reject longer values rather than
    # silently hashing a truncated password that could collide with another input.
    if len(encoded) > 72:
        raise ValueError("Password must be at most 72 UTF-8 bytes.")
    return bcrypt.hashpw(encoded, bcrypt.gensalt(rounds=12)).decode()


def verify_password(password: str, hashed: str | None) -> bool:
    if not hashed:
        return False
    try:
        encoded = password.encode("utf-8")
        if len(encoded) > 72:
            return False
        return bcrypt.checkpw(encoded, hashed.encode())
    except (ValueError, TypeError):
        return False


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def hash_code(code: str) -> str:
    pepper = os.environ.get("BULKBUY_CODE_PEPPER")
    if not pepper:
        raise RuntimeError("BULKBUY_CODE_PEPPER is not configured")
    return hmac.new(
        pepper.encode(),
        code.strip().upper().encode(),
        hashlib.sha256
    ).hexdigest()
