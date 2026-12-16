
from sqlalchemy import (
    Column, Integer, String, Float, ForeignKey,
    DateTime, Boolean, UniqueConstraint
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


class Product(Base):
    __tablename__ = "products"

    product_id = Column(Integer, primary_key=True, index=True)
    product_name = Column(String(150), nullable=False)
    description = Column(String(500))
    category = Column(String(100))
    original_price = Column(Float, nullable=False)
    stock = Column(Integer, default=0)
    dealer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)

    dealer = relationship("User", back_populates="products")
    pools = relationship("Pool", back_populates="product")


class Pool(Base):
    __tablename__ = "pools"

    pool_id = Column(Integer, primary_key=True, index=True)

    # Product information
    product_id = Column(
        Integer, ForeignKey("products.product_id"), nullable=True
    )
    product_name = Column(String(150), nullable=False)
    category = Column(String(100))

    # Pool information
    created_by = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    target_qty = Column(Integer, nullable=False)
    joined_qty = Column(Integer, default=0)
    base_price = Column(Float, nullable=False)
    deadline = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(30), default="open")

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # Backward-compatible names used by the existing pool test
    target_buyers = synonym("target_qty")
    current_buyers = synonym("joined_qty")

    product = relationship("Product", back_populates="pools")
    creator = relationship("User", back_populates="created_pools")
    members = relationship("PoolMember", back_populates="pool")
    bids = relationship("Bid", back_populates="pool")
    redemptions = relationship("Redemption", back_populates="pool")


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
    min_qty = Column(Integer, nullable=False)
    delivery_days = Column(Integer, nullable=False)
    notes = Column(String(500))
    status = Column(String(20), default="pending")

    pool = relationship("Pool", back_populates="bids")


class Redemption(Base):
    __tablename__ = "redemptions"

    redemption_id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    qr_code = Column(String(255), unique=True, nullable=False)
    redeemed = Column(Boolean, default=False)
    redeemed_at = Column(DateTime(timezone=True), nullable=True)

    pool = relationship("Pool", back_populates="redemptions")
class OfferResponse(Base):
    __tablename__ = "offer_responses"

    response_id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    bid_id = Column(Integer, ForeignKey("bids.bid_id"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    decision = Column(String(20), nullable=False)  # "accepted" or "rejected"
    responded_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("pool_id", "buyer_id", name="unique_buyer_offer_response"),
    )
