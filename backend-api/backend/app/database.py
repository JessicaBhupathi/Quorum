import os
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base


# Get the main project directory
BASE_DIR = Path(__file__).resolve().parents[2]

# Keep the existing SQLite database as the local fallback
DATABASE_DIR = BASE_DIR / "database"
DATABASE_DIR.mkdir(exist_ok=True)

SQLITE_URL = f"sqlite:///{DATABASE_DIR / 'bulk_buying.db'}"

# Use Neon when DATABASE_URL is configured; otherwise use SQLite
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()

if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace(
        "postgres://", "postgresql+psycopg://", 1
    )
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace(
        "postgresql://", "postgresql+psycopg://", 1
    )

USING_POSTGRES = DATABASE_URL.startswith("postgresql+psycopg://")

if not DATABASE_URL:
    DATABASE_URL = SQLITE_URL

# Create database engine
if USING_POSTGRES:
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True
    )
else:
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False}
    )

# Create database sessions
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)

# Base class for database models
Base = declarative_base()


# Database connection dependency
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


if __name__ == "__main__":
    with engine.connect():
        print("Database connected successfully!")
        print(
            "Database type:",
            "Neon PostgreSQL" if USING_POSTGRES else "Local SQLite"
        )