"""Tables. In the real product `users` and `buyers` already exist in the main BulkBuy database."""

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    role: Mapped[str] = mapped_column(String(10))  # 'admin' | 'dealer'
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(100))
    business_name: Mapped[str] = mapped_column(String(120), default="")
    owner_name: Mapped[str] = mapped_column(String(80), default="")
    phone: Mapped[str] = mapped_column(String(15), default="")
    city: Mapped[str] = mapped_column(String(60), default="")
    gstin: Mapped[str] = mapped_column(String(15), default="")
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime)


class SessionRow(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)  # only the hash is stored
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime)


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[str] = mapped_column(String(200))


class Buyer(Base):
    """Private buyer data. Never serialised by any dealer endpoint."""

    __tablename__ = "buyers"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    phone: Mapped[str] = mapped_column(String(15))
    password_hash: Mapped[str] = mapped_column(String(100))


class Pool(Base):
    __tablename__ = "pools"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    title: Mapped[str] = mapped_column(String(120))
    category: Mapped[str] = mapped_column(String(20), index=True)
    brand: Mapped[str | None] = mapped_column(String(60), nullable=True)
    city: Mapped[str] = mapped_column(String(60), index=True)
    standard_price: Mapped[int] = mapped_column(Integer)
    deposit: Mapped[int] = mapped_column(Integer)
    member_count: Mapped[int] = mapped_column(Integer)
    min_buyers: Mapped[int] = mapped_column(Integer, default=5)
    max_buyers: Mapped[int] = mapped_column(Integer, default=20)
    closes_at: Mapped[datetime] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(String(20))  # open | bidding | offer_published | closed


class Bid(Base):
    __tablename__ = "bids"
    __table_args__ = (UniqueConstraint("pool_id", "dealer_id", name="uq_bid_pool_dealer"),)
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    pool_id: Mapped[str] = mapped_column(ForeignKey("pools.id"), index=True)
    dealer_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    stock_confirmed: Mapped[bool] = mapped_column(Boolean)
    status: Mapped[str] = mapped_column(String(10))  # sealed | won | lost (changed only by admin)
    submitted_at: Mapped[datetime] = mapped_column(DateTime)
    tiers: Mapped[list["BidTier"]] = relationship(order_by="BidTier.min_buyers", lazy="selectin")
    pool: Mapped[Pool] = relationship(lazy="joined")


class BidTier(Base):
    __tablename__ = "bid_tiers"
    __table_args__ = (UniqueConstraint("bid_id", "min_buyers", name="uq_tier"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    bid_id: Mapped[str] = mapped_column(ForeignKey("bids.id"), index=True)
    min_buyers: Mapped[int] = mapped_column(Integer)
    price: Mapped[int] = mapped_column(Integer)


class Offer(Base):
    __tablename__ = "offers"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    reference: Mapped[str] = mapped_column(String(30), unique=True)
    pool_id: Mapped[str] = mapped_column(ForeignKey("pools.id"))
    bid_id: Mapped[str | None] = mapped_column(ForeignKey("bids.id"), nullable=True)
    dealer_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    buyer_id: Mapped[str] = mapped_column(ForeignKey("buyers.id"))
    product_title: Mapped[str] = mapped_column(String(120))
    approved_price: Mapped[int] = mapped_column(Integer)
    deposit: Mapped[int] = mapped_column(Integer)
    valid_until: Mapped[datetime] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(String(10))  # active | used | cancelled
    created_at: Mapped[datetime] = mapped_column(DateTime)
    pool: Mapped[Pool] = relationship(lazy="joined")
    buyer: Mapped[Buyer] = relationship(lazy="joined")


class DealCode(Base):
    __tablename__ = "deal_codes"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    offer_id: Mapped[str] = mapped_column(ForeignKey("offers.id"), unique=True)
    code_hash: Mapped[str] = mapped_column(String(64), unique=True)  # HMAC of the code; plaintext is never stored
    used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Purchase(Base):
    __tablename__ = "purchases"
    __table_args__ = (UniqueConstraint("dealer_id", "transaction_ref", name="uq_purchase_txn"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    reference: Mapped[str] = mapped_column(String(30), unique=True)
    offer_id: Mapped[str] = mapped_column(ForeignKey("offers.id"), unique=True)  # one purchase per offer
    dealer_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    transaction_ref: Mapped[str] = mapped_column(String(40))
    invoice_number: Mapped[str] = mapped_column(String(40))
    amount: Mapped[int] = mapped_column(Integer)
    purchase_date: Mapped[str] = mapped_column(String(10))
    product_detail: Mapped[str] = mapped_column(String(200))
    notes: Mapped[str] = mapped_column(String(300), default="")
    confirmed_at: Mapped[datetime] = mapped_column(DateTime)


class VerifyAttempt(Base):
    __tablename__ = "verify_attempts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    dealer_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    at: Mapped[datetime] = mapped_column(DateTime)
    success: Mapped[bool] = mapped_column(Boolean)
