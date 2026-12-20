from datetime import UTC, datetime


def now() -> datetime:
    """Current UTC time as a naive datetime (SQLite stores naive). Tests monkeypatch this."""
    return datetime.now(UTC).replace(tzinfo=None)


def iso(value: datetime) -> str:
    return value.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
