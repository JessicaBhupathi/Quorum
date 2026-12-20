from sqlalchemy import (
    Column, Integer, String, Float, ForeignKey,
    DateTime, Boolean, UniqueConstraint, Text
)
from sqlalchemy.orm import relationship, synonym
from sqlalchemy.sql import func

from backend.app.database import Base


class User(Base):
    __tablename__ = "users"

    user_id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    email = Column(String(150), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="buyer")

    business_name = Column(String(150), nullable=True)
    gst_number = Column(String(30), nullable=True)
    status = Column(String(20), nullable=False, default="pending")

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    products = relationship("Product", back_populates="dealer")
    created_pools = relationship("Pool", back_populates="creator")
    pool_memberships = relationship("PoolMember", back_populates="user")
    offer_responses = relationship("OfferResponse", back_populates="buyer")
    verification_codes = relationship("VerificationCode", back_populates="buyer")


class Product(Base):
    __tablename__ = "products"

    product_id = Column(Integer, primary_key=True, index=True)
    product_name = Column(String(150), nullable=False)
    description = Column(String(500))
    category = Column(String(100))
    original_price = Column(Float, nullable=False)
    stock = Column(Integer, default=0)
    dealer_id = Column(Integer, ForeignKey("users.user_id"), nullable=True)
    dealer = relationship("User", back_populates="products")
    pools = relationship("Pool", back_populates="product")


class Pool(Base):
    __tablename__ = "pools"

    pool_id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.product_id"), nullable=True)
    product_name = Column(String(150), nullable=True)
    category = Column(String(100))
    location = Column(String(150), nullable=True)
    created_by = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    target_qty = Column(Integer, nullable=False)
    joined_qty = Column(Integer, default=0)
    base_price = Column(Float, nullable=False)
    deadline = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(30), default="open")

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    target_buyers = synonym("target_qty")
    current_buyers = synonym("joined_qty")

    product = relationship("Product", back_populates="pools")
    creator = relationship("User", back_populates="created_pools")
    members = relationship("PoolMember", back_populates="pool")
    bids = relationship("Bid", back_populates="pool")
    redemptions = relationship("Redemption", back_populates="pool")
    offer_responses = relationship("OfferResponse", back_populates="pool")
    verification_codes = relationship("VerificationCode", back_populates="pool")
    city = Column(String(100), nullable=True)
    deposit = Column(Integer, nullable=False, default=0, server_default="0")
    min_buyers = Column(Integer, nullable=False, default=5, server_default="5")
    closes_at = Column(DateTime(timezone=True), nullable=True)


class PoolMember(Base):
    __tablename__ = "pool_members"

    member_id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    joined_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("pool_id", "user_id", name="unique_pool_member"),
    )

    pool = relationship("Pool", back_populates="members")
    user = relationship("User", back_populates="pool_memberships")


class Bid(Base):
    __tablename__ = "bids"

    bid_id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    dealer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    dealer_name = Column(String(150), nullable=False)

    offered_price = Column(Float, nullable=False)
    approved_final_price = Column(Float, nullable=True)

    min_qty = Column(Integer, nullable=False)
    delivery_days = Column(Integer, nullable=False)
    notes = Column(String(500))
    status = Column(String(20), default="pending")

    pool = relationship("Pool", back_populates="bids")
    offer_responses = relationship("OfferResponse", back_populates="bid")
    verification_codes = relationship("VerificationCode", back_populates="bid")


class OfferResponse(Base):
    __tablename__ = "offer_responses"

    response_id = Column(Integer, primary_key=True, index=True)
    bid_id = Column(Integer, ForeignKey("bids.bid_id"), nullable=False)
    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)

    response = Column(String(20), nullable=False)
    decision = synonym("response")
    responded_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint(
            "bid_id", "buyer_id",
            name="unique_buyer_offer_response"
        ),
    )

    bid = relationship("Bid", back_populates="offer_responses")
    pool = relationship("Pool", back_populates="offer_responses")
    buyer = relationship("User", back_populates="offer_responses")


class VerificationCode(Base):
    __tablename__ = "verification_codes"

    verification_id = Column(Integer, primary_key=True, index=True)
    code = Column(String(100), unique=True, nullable=False, index=True)

    bid_id = Column(Integer, ForeignKey("bids.bid_id"), nullable=False)
    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)

    expires_at = Column(DateTime(timezone=True), nullable=False)
    is_redeemed = Column(Boolean, default=False, nullable=False)
    redeemed_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint(
            "bid_id", "buyer_id",
            name="unique_buyer_bid_verification"
        ),
    )

    bid = relationship("Bid", back_populates="verification_codes")
    pool = relationship("Pool", back_populates="verification_codes")
    buyer = relationship("User", back_populates="verification_codes")


class Redemption(Base):
    __tablename__ = "redemptions"

    redemption_id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    qr_code = Column(String(255), unique=True, nullable=False)
    redeemed = Column(Boolean, default=False)
    redeemed_at = Column(DateTime(timezone=True), nullable=True)

    pool = relationship("Pool", back_populates="redemptions")


# ---------------- MEMBER 4: ADMIN GOVERNANCE MODELS ----------------

class Company(Base):
    __tablename__ = "companies"

    company_id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), unique=True, nullable=False)
    category = Column(String(100), nullable=True)
    status = Column(String(20), nullable=False, default="active")
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class PolicySetting(Base):
    __tablename__ = "policy_settings"

    policy_id = Column(Integer, primary_key=True, index=True)
    version = Column(Integer, nullable=False, default=1)
    main_pool_deposit_pct = Column(Float, nullable=False, default=5.0)
    waitlist_deposit_pct = Column(Float, nullable=False, default=2.5)
    dealer_advance_pct = Column(Float, nullable=False, default=20.0)
    replacement_window_hours = Column(Integer, nullable=False, default=24)
    sealed_exit_forfeiture_rule = Column(String(300), nullable=True)
    disclaimer_text = Column(Text, nullable=True)
    updated_by = Column(Integer, ForeignKey("users.user_id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class WaitingListEntry(Base):
    __tablename__ = "waiting_list_entries"

    waitlist_id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    queue_position = Column(Integer, nullable=False)
    deposit_amount = Column(Float, nullable=False, default=0.0)
    deposit_status = Column(String(30), nullable=False, default="paid")  # paid, refunded, forfeited
    invite_status = Column(String(30), nullable=False, default="waiting")  # waiting, invited, accepted, expired, failed
    payment_deadline = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class AuditLog(Base):
    __tablename__ = "audit_logs"

    log_id = Column(Integer, primary_key=True, index=True)
    admin_id = Column(Integer, ForeignKey("users.user_id"), nullable=True)
    action = Column(String(120), nullable=False)
    target_type = Column(String(60), nullable=True)
    target_id = Column(Integer, nullable=True)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
