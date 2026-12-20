from sqlalchemy import (
    Boolean, Column, DateTime, ForeignKey, Integer, String,
    UniqueConstraint
)
from sqlalchemy.sql import func

from backend.app.database import Base


class DealerProfile(Base):
    __tablename__ = "dealer_profiles"

    profile_id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.user_id"),
                     unique=True, nullable=False)
    business_name = Column(String(150), nullable=False)
    owner_name = Column(String(100), nullable=False)
    phone = Column(String(20), nullable=False)
    city = Column(String(100), nullable=False)
    gstin = Column(String(20), unique=True, nullable=False)
    verified = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class DealerSession(Base):
    __tablename__ = "dealer_sessions"

    session_id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class DealerBid(Base):
    __tablename__ = "dealer_bids"

    bid_id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    dealer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    stock_confirmed = Column(Boolean, default=False, nullable=False)
    # status = Column(String(20), default="pending", nullable=False)
    status = Column(String(20), default="sealed", nullable=False)
    submitted_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("pool_id", "dealer_id",
                         name="unique_dealer_pool_bid"),
    )


class DealerBidTier(Base):
    __tablename__ = "dealer_bid_tiers"

    tier_id = Column(Integer, primary_key=True, index=True)
    bid_id = Column(Integer, ForeignKey("dealer_bids.bid_id"), nullable=False)
    min_buyers = Column(Integer, nullable=False)
    price = Column(Integer, nullable=False)

    __table_args__ = (
        UniqueConstraint("bid_id", "min_buyers", name="unique_bid_tier"),
    )


class DealerSetting(Base):
    __tablename__ = "dealer_settings"

    key = Column(String(100), primary_key=True)
    value = Column(String(20), nullable=False)
