from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class LoginIn(CamelModel):
    email: str
    password: str


class RegisterIn(CamelModel):
    business_name: str
    owner_name: str
    phone: str
    email: str
    city: str
    gstin: str
    password: str


class SettingsIn(CamelModel):
    dealer_registration_enabled: bool


class BidIn(CamelModel):
    prices: dict[str, int]
    stock_confirmed: bool


class VerifyIn(CamelModel):
    code: str


class PurchaseIn(CamelModel):
    transaction_ref: str
    invoice_number: str
    amount: int
    purchase_date: str
    product_detail: str
    notes: str | None = None
