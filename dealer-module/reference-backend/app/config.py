"""Settings from environment variables. No secrets live in code."""

import os
from dataclasses import dataclass

DEV_PEPPER = "dev-only-pepper-not-for-production"


@dataclass(frozen=True)
class Settings:
    database_url: str
    env: str
    code_pepper: str
    session_hours: int
    cookie_secure: bool


def get_settings() -> Settings:
    env = os.environ.get("BULKBUY_ENV", "dev").lower()
    pepper = os.environ.get("BULKBUY_CODE_PEPPER", "")
    if env in {"prod", "production", "staging"} and (not pepper or pepper == DEV_PEPPER or len(pepper) < 32):
        raise RuntimeError("BULKBUY_CODE_PEPPER must be a random value of 32+ characters in production")
    return Settings(
        database_url=os.environ.get("BULKBUY_DATABASE_URL", "sqlite:///./dealer_reference.db"),
        env=env,
        code_pepper=pepper or DEV_PEPPER,
        session_hours=int(os.environ.get("BULKBUY_SESSION_HOURS", "8")),
        cookie_secure=env in {"prod", "production", "staging"},
    )
