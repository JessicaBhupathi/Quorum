
from sqlalchemy import (
    Column, Integer, String, Float, ForeignKey,
    DateTime, Boolean, UniqueConstraint, Text
)
from sqlalchemy.orm import relationship, synonym
from sqlalchemy.sql import func

from backend.app.database import Base


# =========================================================
# USERS
# =========================================================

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
    verification_codes = relationship(
        "VerificationCode", back_populates="buyer"
    )
    waiting_list_entries = relationship(
        "WaitingListEntry", back_populates="buyer"
    )
    payments = relationship("Payment", back_populates="buyer")
    refunds = relationship("PaymentRefund", back_populates="buyer")
    dealer_settlements = relationship(
        "DealerSettlement",
        back_populates="dealer",
        foreign_keys="DealerSettlement.dealer_id",
    )


# =========================================================
# PRODUCT FAMILIES
# Company -> Product Family -> Product Model
# =========================================================

class ProductFamily(Base):
    __tablename__ = "product_families"

    family_id = Column(Integer, primary_key=True, index=True)
    company_name = Column(String(150), nullable=False, index=True)
    family_name = Column(String(150), nullable=False)
    category = Column(String(100), nullable=True)
    description = Column(String(500), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint(
            "company_name",
            "family_name",
            name="unique_company_product_family",
        ),
    )

    products = relationship("Product", back_populates="family")
    pools = relationship("Pool", back_populates="family")


# =========================================================
# PRODUCTS / INDIVIDUAL MODELS
# =========================================================

class Product(Base):
    __tablename__ = "products"

    product_id = Column(Integer, primary_key=True, index=True)
    product_name = Column(String(150), nullable=False)
    description = Column(String(500))
    category = Column(String(100))
    original_price = Column(Float, nullable=False)
    stock = Column(Integer, default=0)

    dealer_id = Column(Integer, ForeignKey("users.user_id"), nullable=True)

    # Nullable so existing product records remain valid.
    family_id = Column(
        Integer,
        ForeignKey("product_families.family_id"),
        nullable=True,
        index=True,
    )

    dealer = relationship("User", back_populates="products")
    family = relationship("ProductFamily", back_populates="products")
    pools = relationship("Pool", back_populates="product")
    pool_selections = relationship(
        "PoolProductSelection", back_populates="product"
    )


# =========================================================
# POOLS
# =========================================================

class Pool(Base):
    __tablename__ = "pools"

    pool_id = Column(Integer, primary_key=True, index=True)

    product_id = Column(Integer, ForeignKey("products.product_id"), nullable=True)
    family_id = Column(
        Integer,
        ForeignKey("product_families.family_id"),
        nullable=True,
        index=True,
    )

    product_name = Column(String(150), nullable=False)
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
    family = relationship("ProductFamily", back_populates="pools")
    creator = relationship("User", back_populates="created_pools")

    members = relationship("PoolMember", back_populates="pool")
    bids = relationship("Bid", back_populates="pool")
    redemptions = relationship("Redemption", back_populates="pool")
    offer_responses = relationship("OfferResponse", back_populates="pool")
    verification_codes = relationship(
        "VerificationCode", back_populates="pool"
    )

    product_selections = relationship(
        "PoolProductSelection", back_populates="pool"
    )
    waiting_list_entries = relationship(
        "WaitingListEntry", back_populates="pool"
    )
    payments = relationship("Payment", back_populates="pool")
    dealer_settlements = relationship(
        "DealerSettlement", back_populates="pool"
    )


# =========================================================
# MODELS ALLOWED IN A POOL
# =========================================================

class PoolProductSelection(Base):
    __tablename__ = "pool_product_selections"

    selection_id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    product_id = Column(Integer, ForeignKey("products.product_id"), nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint(
            "pool_id",
            "product_id",
            name="unique_pool_product_selection",
        ),
    )

    pool = relationship("Pool", back_populates="product_selections")
    product = relationship("Product", back_populates="pool_selections")


# =========================================================
# CONFIRMED POOL MEMBERS
# Membership is created only after required payment succeeds.
# =========================================================

class PoolMember(Base):
    __tablename__ = "pool_members"

    member_id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)

    selected_product_id = Column(
        Integer, ForeignKey("products.product_id"), nullable=True
    )

    selected_price_paise = Column(Integer, nullable=True)

    deposit_payment_id = Column(
        Integer,
        ForeignKey("payments.payment_id"),
        nullable=True,
        unique=True,
    )

    membership_status = Column(
        String(30),
        nullable=False,
        default="active",
        server_default="active",
    )

    joined_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("pool_id", "user_id", name="unique_pool_member"),
    )

    pool = relationship("Pool", back_populates="members")
    user = relationship("User", back_populates="pool_memberships")
    selected_product = relationship("Product")
    deposit_payment = relationship("Payment")


# =========================================================
# DEALER BIDS
# =========================================================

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
    verification_codes = relationship(
        "VerificationCode", back_populates="bid"
    )


# =========================================================
# BUYER OFFER RESPONSES
# =========================================================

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
            "bid_id",
            "buyer_id",
            name="unique_buyer_offer_response",
        ),
    )

    bid = relationship("Bid", back_populates="offer_responses")
    pool = relationship("Pool", back_populates="offer_responses")
    buyer = relationship("User", back_populates="offer_responses")


# =========================================================
# VERIFICATION CODES
# =========================================================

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
            "bid_id",
            "buyer_id",
            name="unique_buyer_bid_verification",
        ),
    )

    bid = relationship("Bid", back_populates="verification_codes")
    pool = relationship("Pool", back_populates="verification_codes")
    buyer = relationship("User", back_populates="verification_codes")


# =========================================================
# REDEMPTIONS
# =========================================================

class Redemption(Base):
    __tablename__ = "redemptions"

    redemption_id = Column(Integer, primary_key=True, index=True)
    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)

    qr_code = Column(String(255), unique=True, nullable=False)
    redeemed = Column(Boolean, default=False)
    redeemed_at = Column(DateTime(timezone=True), nullable=True)

    pool = relationship("Pool", back_populates="redemptions")


# =========================================================
# WAITING LIST
# =========================================================

class WaitingListEntry(Base):
    __tablename__ = "waiting_list_entries"

    entry_id = Column(Integer, primary_key=True, index=True)

    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)
    product_id = Column(Integer, ForeignKey("products.product_id"), nullable=False)

    reservation_deposit_paise = Column(Integer, nullable=False)

    status = Column(String(30), nullable=False, default="waiting")

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    allocated_at = Column(DateTime(timezone=True), nullable=True)
    closed_at = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint(
            "pool_id",
            "buyer_id",
            name="unique_waiting_list_buyer",
        ),
    )

    pool = relationship("Pool", back_populates="waiting_list_entries")
    buyer = relationship("User", back_populates="waiting_list_entries")
    product = relationship("Product")

    payments = relationship(
        "Payment", back_populates="waiting_list_entry"
    )
    invitations = relationship(
        "WaitingListInvitation", back_populates="entry"
    )


# =========================================================
# WAITING LIST INVITATIONS
# A vacancy round can invite multiple buyers simultaneously.
# =========================================================

class WaitingListInvitation(Base):
    __tablename__ = "waiting_list_invitations"

    invitation_id = Column(Integer, primary_key=True, index=True)

    entry_id = Column(
        Integer,
        ForeignKey("waiting_list_entries.entry_id"),
        nullable=False,
    )

    vacancy_number = Column(Integer, nullable=False)
    deadline = Column(DateTime(timezone=True), nullable=False)

    status = Column(String(30), nullable=False, default="invited")

    invited_at = Column(DateTime(timezone=True), server_default=func.now())
    paid_at = Column(DateTime(timezone=True), nullable=True)
    allocated_at = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint(
            "entry_id",
            "vacancy_number",
            name="unique_entry_vacancy_invitation",
        ),
    )

    entry = relationship("WaitingListEntry", back_populates="invitations")
    payments = relationship("Payment", back_populates="invitation")


# =========================================================
# PAYMENTS
# Amounts are stored as integer paise.
# purpose examples:
# main_pool_deposit, reservation_deposit, slot_purchase
# =========================================================

class Payment(Base):
    __tablename__ = "payments"

    payment_id = Column(Integer, primary_key=True, index=True)

    buyer_id = Column(
        Integer, ForeignKey("users.user_id"), nullable=False, index=True
    )
    pool_id = Column(
        Integer, ForeignKey("pools.pool_id"), nullable=False, index=True
    )

    product_id = Column(
        Integer, ForeignKey("products.product_id"), nullable=True
    )

    waiting_list_entry_id = Column(
        Integer,
        ForeignKey("waiting_list_entries.entry_id"),
        nullable=True,
        index=True,
    )

    invitation_id = Column(
        Integer,
        ForeignKey("waiting_list_invitations.invitation_id"),
        nullable=True,
        index=True,
    )

    purpose = Column(
        String(40),
        nullable=False,
        default="main_pool_deposit",
        server_default="main_pool_deposit",
    )

    amount_paise = Column(Integer, nullable=False)
    currency = Column(String(10), nullable=False, default="INR")

    # Existing Razorpay references are preserved.
    razorpay_order_id = Column(String(100), unique=True, nullable=False)
    razorpay_payment_id = Column(String(100), unique=True, nullable=True)
    razorpay_refund_id = Column(String(100), unique=True, nullable=True)

    status = Column(String(30), nullable=False, default="created")
    refund_status = Column(String(30), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    paid_at = Column(DateTime(timezone=True), nullable=True)
    refunded_at = Column(DateTime(timezone=True), nullable=True)

    buyer = relationship("User", back_populates="payments")
    pool = relationship("Pool", back_populates="payments")
    product = relationship("Product")

    waiting_list_entry = relationship(
        "WaitingListEntry", back_populates="payments"
    )
    invitation = relationship(
        "WaitingListInvitation", back_populates="payments"
    )
    refunds = relationship("PaymentRefund", back_populates="payment")


# =========================================================
# SEPARATE REFUND RECORDS
# One refund record per original payment.
# =========================================================

class PaymentRefund(Base):
    __tablename__ = "payment_refunds"

    refund_id = Column(Integer, primary_key=True, index=True)

    payment_id = Column(
        Integer, ForeignKey("payments.payment_id"), nullable=False
    )
    buyer_id = Column(
        Integer, ForeignKey("users.user_id"), nullable=False
    )

    refund_reference = Column(
        String(100), unique=True, nullable=False, index=True
    )
    idempotency_key = Column(
        String(150), unique=True, nullable=False
    )

    razorpay_refund_id = Column(
        String(100), unique=True, nullable=True
    )

    amount_paise = Column(Integer, nullable=False)
    currency = Column(String(10), nullable=False, default="INR")

    status = Column(String(30), nullable=False, default="pending")
    reason = Column(String(500), nullable=True)
    failure_reason = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    processed_at = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint(
            "payment_id",
            name="unique_refund_per_payment",
        ),
    )

    payment = relationship("Payment", back_populates="refunds")
    buyer = relationship("User", back_populates="refunds")


# =========================================================
# DEALER SETTLEMENT
# Readiness, shipping handover and payment authorization
# are separate recorded stages.
# =========================================================

class DealerSettlement(Base):
    __tablename__ = "dealer_settlements"

    settlement_id = Column(Integer, primary_key=True, index=True)

    pool_id = Column(Integer, ForeignKey("pools.pool_id"), nullable=False)
    dealer_id = Column(Integer, ForeignKey("users.user_id"), nullable=False)

    agreed_amount_paise = Column(Integer, nullable=False)
    currency = Column(String(10), nullable=False, default="INR")

    status = Column(String(30), nullable=False, default="pending")

    readiness_verified = Column(Boolean, nullable=False, default=False)
    readiness_evidence = Column(Text, nullable=True)
    readiness_verified_at = Column(DateTime(timezone=True), nullable=True)
    readiness_verified_by = Column(
        Integer, ForeignKey("users.user_id"), nullable=True
    )

    shipping_handover_verified = Column(
        Boolean, nullable=False, default=False
    )
    shipping_evidence = Column(Text, nullable=True)
    shipping_handover_verified_at = Column(
        DateTime(timezone=True), nullable=True
    )
    shipping_verified_by = Column(
        Integer, ForeignKey("users.user_id"), nullable=True
    )

    settlement_authorized_at = Column(DateTime(timezone=True), nullable=True)
    settlement_authorized_by = Column(
        Integer, ForeignKey("users.user_id"), nullable=True
    )

    settlement_reference = Column(String(150), unique=True, nullable=True)
    settled_at = Column(DateTime(timezone=True), nullable=True)
    failure_reason = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint(
            "pool_id",
            "dealer_id",
            name="unique_pool_dealer_settlement",
        ),
    )

    pool = relationship("Pool", back_populates="dealer_settlements")
    dealer = relationship(
        "User",
        back_populates="dealer_settlements",
        foreign_keys=[dealer_id],
    )
