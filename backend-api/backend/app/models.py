
from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime, UniqueConstraint
from sqlalchemy.sql import func

from backend.app.database import Base


class User(Base):
    __tablename__ = "users"

    user_id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    email = Column(String(150), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="buyer")
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Product(Base):
    __tablename__ = "products"

    product_id = Column(Integer, primary_key=True, index=True)
    product_name = Column(String(150), nullable=False)
    description = Column(String(500))
    category = Column(String(100))
    original_price = Column(Float, nullable=False)
    stock = Column(Integer, default=0)
    dealer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)


class Pool(Base):
    __tablename__ = "pools"

    pool_id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey(
        "products.product_id"), nullable=False)
    created_by = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    target_buyers = Column(Integer, nullable=False)
    current_buyers = Column(Integer, default=0)
    status = Column(String(30), default="open")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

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
