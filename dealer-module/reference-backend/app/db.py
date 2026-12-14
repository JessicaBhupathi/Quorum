from collections.abc import Iterator

from sqlalchemy import Engine, create_engine, event, text
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from .config import get_settings
from .models import Base

# Immutability enforced by the database itself, so even a buggy route or a manual UPDATE cannot
# change a submitted bid's prices, owner, pool or time, or touch a purchase record.
TRIGGERS = [
    """CREATE TRIGGER IF NOT EXISTS bids_immutable BEFORE UPDATE OF pool_id, dealer_id, stock_confirmed,
       submitted_at, id ON bids BEGIN SELECT RAISE(ABORT, 'submitted bids are immutable'); END""",
    "CREATE TRIGGER IF NOT EXISTS bids_no_delete BEFORE DELETE ON bids BEGIN SELECT RAISE(ABORT, 'submitted bids are immutable'); END",
    "CREATE TRIGGER IF NOT EXISTS tiers_no_update BEFORE UPDATE ON bid_tiers BEGIN SELECT RAISE(ABORT, 'submitted bids are immutable'); END",
    "CREATE TRIGGER IF NOT EXISTS tiers_no_delete BEFORE DELETE ON bid_tiers BEGIN SELECT RAISE(ABORT, 'submitted bids are immutable'); END",
    "CREATE TRIGGER IF NOT EXISTS purchases_no_update BEFORE UPDATE ON purchases BEGIN SELECT RAISE(ABORT, 'purchase records are immutable'); END",
    "CREATE TRIGGER IF NOT EXISTS purchases_no_delete BEFORE DELETE ON purchases BEGIN SELECT RAISE(ABORT, 'purchase records are immutable'); END",
]


def make_engine(url: str) -> Engine:
    kwargs: dict = {}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
        if ":memory:" in url or url in {"sqlite://", "sqlite:///"}:
            kwargs["poolclass"] = StaticPool
    engine = create_engine(url, **kwargs)
    if url.startswith("sqlite"):

        @event.listens_for(engine, "connect")
        def _pragmas(conn, _rec):  # type: ignore[no-untyped-def]
            cur = conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            cur.close()

    return engine


def init_db(engine: Engine) -> None:
    Base.metadata.create_all(engine)
    if engine.dialect.name == "sqlite":
        with engine.begin() as conn:
            for ddl in TRIGGERS:
                conn.execute(text(ddl))


def drop_all(engine: Engine) -> None:
    Base.metadata.drop_all(engine)


class Database:
    """Engine + session factory, created once per app so tests can use isolated in-memory databases."""

    def __init__(self, url: str | None = None) -> None:
        self.engine = make_engine(url or get_settings().database_url)
        self.factory = sessionmaker(bind=self.engine, expire_on_commit=False)

    def session(self) -> Iterator[Session]:
        with self.factory() as db:
            yield db
