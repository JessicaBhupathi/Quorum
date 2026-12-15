
from datetime import datetime
from typing import Optional, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# ---------------- USER SCHEMAS ----------------

class UserRegister(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=8)
    role: str = "buyer"
    business_name: Optional[str] = None
    gst_number: Optional[str] = None


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    user_id: int
    name: str
    email: str
    role: str
    business_name: Optional[str] = None
    status: str

    model_config = ConfigDict(from_attributes=True)


# ---------------- PRODUCT SCHEMAS ----------------

class ProductResponse(BaseModel):
    product_id: int
    product_name: str
    description: Optional[str] = None
    category: Optional[str] = None
    original_price: float
    stock: int
    dealer_id: int

    model_config = ConfigDict(from_attributes=True)


# ---------------- POOL SCHEMAS ----------------

class PoolCreate(BaseModel):
    product_id: int
    target_qty: int = Field(..., gt=0)
    deadline: datetime


class PoolResponse(BaseModel):
    pool_id: int
    product_id: Optional[int] = None
    product_name: str
    category: Optional[str] = None
    target_qty: int
    joined_qty: int
    base_price: float
    deadline: Optional[datetime] = None
    status: str

    model_config = ConfigDict(from_attributes=True)


class PoolJoin(BaseModel):
    pass


# ---------------- BID SCHEMAS ----------------

class BidCreate(BaseModel):
    pool_id: int
    offered_price: float = Field(..., gt=0)
    min_qty: int = Field(..., gt=0)
    delivery_days: int = Field(..., gt=0)
    notes: Optional[str] = None


class BidResponse(BaseModel):
    bid_id: int
    pool_id: int
    dealer_id: int
    dealer_name: str
    offered_price: float
    min_qty: int
    delivery_days: int
    notes: Optional[str] = None
    status: str

    model_config = ConfigDict(from_attributes=True)


# ---------------- OFFER RESPONSE SCHEMAS ----------------

class OfferDecision(BaseModel):
    response: Literal["accepted", "declined"]


class OfferResponseResponse(BaseModel):
    response_id: int
    bid_id: int
    pool_id: int
    buyer_id: int
    response: str
    responded_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# ---------------- VERIFICATION CODE SCHEMAS ----------------

class VerificationCodeResponse(BaseModel):
    verification_id: int
    code: str
    bid_id: int
    pool_id: int
    buyer_id: int
    expires_at: datetime
    is_redeemed: bool
    redeemed_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# ---------------- REDEMPTION SCHEMAS ----------------

class RedemptionResponse(BaseModel):
    redemption_id: int
    pool_id: int
    buyer_id: int
    qr_code: str
    redeemed: bool
    redeemed_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)
