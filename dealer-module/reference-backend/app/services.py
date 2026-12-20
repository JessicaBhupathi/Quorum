"""Business rules. Routes stay thin; everything dealer-specific is filtered by the caller's id here."""


import secrets
import uuid
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import clock
from .config import get_settings
from .errors import ApiError
from .models import Bid, BidTier, DealCode, Offer, Pool, Purchase, SessionRow, Setting, User, VerifyAttempt
from .security import hash_code, hash_password, hash_token, new_session_token, verify_password
from .validation import (
    TIERS,
    normalize_phone,
    parse_code,
    validate_bid,
    validate_purchase,
    validate_registration,
)

REG_KEY = "dealer_registration_enabled"
MAX_FAILED_VERIFY = 10
VERIFY_WINDOW = timedelta(minutes=15)


# ---------------------------------------------------------------- settings / admin
def registration_enabled(db: Session) -> bool:
    row = db.get(Setting, REG_KEY)
    return bool(row and row.value == "true")


def set_registration_enabled(db: Session, enabled: bool) -> None:
    row = db.get(Setting, REG_KEY)
    if row is None:
        db.add(Setting(key=REG_KEY, value="true" if enabled else "false"))
    else:
        row.value = "true" if enabled else "false"
    db.commit()


def verify_dealer(db: Session, dealer_id: str) -> User:
    user = db.get(User, dealer_id)
    if user is None or user.role != "dealer":
        raise ApiError(404, "not_found", "Dealer not found.")
    user.verified = True
    db.commit()
    return user


# -------------------------------------------------------------------------- auth
def register_dealer(db: Session, data: dict) -> User:
    if not registration_enabled(db):
        raise ApiError(403, "registration_disabled", "Dealer registration is closed. Ask a BulkBuy admin to enable it.")
    fields = validate_registration(data)
    if fields:
        raise ApiError(422, "invalid_input", "Check the highlighted fields.", fields)
    email = data["email"].strip().lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise ApiError(409, "email_taken", "An account with this email already exists. Sign in instead.")
    user = User(
        id=f"dealer-{uuid.uuid4()}",
        role="dealer",
        email=email,
        password_hash=hash_password(data["password"]),
        business_name=data["business_name"].strip(),
        owner_name=data["owner_name"].strip(),
        phone=normalize_phone(data["phone"]) or "",
        city=data["city"],
        gstin=data["gstin"].strip().upper(),
        verified=False,  # stays unverified until an admin approves
        created_at=clock.now(),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ApiError(409, "email_taken", "An account with this email already exists. Sign in instead.") from exc
    return user


def login(db: Session, email: str, password: str) -> tuple[User, str]:
    user = db.scalar(select(User).where(User.email == email.strip().lower()))
    ok = verify_password(password, user.password_hash if user else None)
    if not user or not ok:
        raise ApiError(401, "invalid_credentials", "Email or password is incorrect.")
    token = new_session_token()
    db.add(SessionRow(token_hash=hash_token(token), user_id=user.id,
                      expires_at=clock.now() + timedelta(hours=get_settings().session_hours)))
    db.commit()
    return user, token


def user_for_token(db: Session, token: str | None) -> User | None:
    if not token:
        return None
    row = db.get(SessionRow, hash_token(token))
    if row is None:
        return None
    if row.expires_at <= clock.now():
        db.delete(row)
        db.commit()
        return None
    return db.get(User, row.user_id)


def logout(db: Session, token: str | None) -> None:
    if token and (row := db.get(SessionRow, hash_token(token))):
        db.delete(row)
        db.commit()


# ------------------------------------------------------------------------ pools
def is_biddable(pool: Pool) -> bool:
    return pool.status in {"open", "bidding"} and pool.closes_at > clock.now()


def list_pools(db: Session, category: str | None, city: str | None) -> list[Pool]:
    stmt = select(Pool).order_by(Pool.closes_at)
    if category:
        stmt = stmt.where(Pool.category == category)
    if city:
        stmt = stmt.where(Pool.city == city)
    return [p for p in db.scalars(stmt) if is_biddable(p)]


def get_pool(db: Session, pool_id: str) -> Pool:
    pool = db.get(Pool, pool_id)
    if pool is None:
        raise ApiError(404, "not_found", "This pool does not exist.")
    return pool


# ------------------------------------------------------------------------- bids
def require_verified(dealer: User) -> None:
    if not dealer.verified:
        raise ApiError(403, "not_verified", "Your business is still being verified. You can bid once an admin approves it.")


def submit_bid(db: Session, dealer: User, pool_id: str, prices: dict[str, int], stock: bool) -> Bid:
    require_verified(dealer)
    pool = get_pool(db, pool_id)
    if not is_biddable(pool):
        raise ApiError(409, "pool_closed", "This pool is closed for bids.")
    if db.scalar(select(Bid.id).where(Bid.pool_id == pool_id, Bid.dealer_id == dealer.id)):
        raise ApiError(409, "already_bid", "You have already placed a sealed bid on this pool.")
    fields = validate_bid(prices, pool.standard_price, stock)
    if fields:
        raise ApiError(422, "invalid_bid", "The bid prices are not valid.", fields)
    bid = Bid(id=f"b-{uuid.uuid4()}", pool_id=pool_id, dealer_id=dealer.id, stock_confirmed=True,
              status="sealed", submitted_at=clock.now())
    bid.tiers = [BidTier(min_buyers=t, price=prices[str(t)]) for t in TIERS]
    db.add(bid)
    try:
        db.commit()
    except IntegrityError as exc:  # two simultaneous submissions: the unique constraint decides
        db.rollback()
        raise ApiError(409, "already_bid", "You have already placed a sealed bid on this pool.") from exc
    return bid


def list_bids(db: Session, dealer: User) -> list[Bid]:
    stmt = select(Bid).where(Bid.dealer_id == dealer.id).order_by(Bid.submitted_at.desc())
    return list(db.scalars(stmt))


def get_bid(db: Session, dealer: User, bid_id: str) -> Bid:
    bid = db.scalar(select(Bid).where(Bid.id == bid_id, Bid.dealer_id == dealer.id))
    if bid is None:
        raise ApiError(404, "not_found", "Bid not found.")
    return bid


# ----------------------------------------------------------- QR / offers / purchase
def masked_name(name: str) -> str:
    parts = name.split()
    return f"{parts[0]} {parts[-1][0]}." if len(parts) > 1 else parts[0]


def offer_status(offer: Offer) -> str:
    if offer.status == "used":
        return "used"
    if offer.status == "cancelled" or offer.valid_until <= clock.now():
        return "expired"
    return "active"


def offer_view(db: Session, offer: Offer) -> dict:
    purchase = db.scalar(select(Purchase).where(Purchase.offer_id == offer.id))
    return {
        "offerId": offer.id, "reference": offer.reference, "product": offer.product_title,
        "poolId": offer.pool_id, "poolRef": offer.pool_id.upper(), "approvedPrice": offer.approved_price,
        "deposit": offer.deposit, "balanceDue": offer.approved_price - offer.deposit,
        "validUntil": clock.iso(offer.valid_until), "status": offer_status(offer),
        "buyerName": masked_name(offer.buyer.name),  # no phone, no full name, no password
        "purchase": purchase_view(purchase) if purchase else None,
    }


def purchase_view(p: Purchase) -> dict:
    return {"reference": p.reference, "confirmedAt": clock.iso(p.confirmed_at), "transactionRef": p.transaction_ref,
            "invoiceNumber": p.invoice_number, "amount": p.amount, "purchaseDate": p.purchase_date,
            "productDetail": p.product_detail}


def verify_code(db: Session, dealer: User, raw_code: str) -> dict:
    require_verified(dealer)
    since = clock.now() - VERIFY_WINDOW
    failed = db.scalar(select(func.count()).select_from(VerifyAttempt).where(
        VerifyAttempt.dealer_id == dealer.id, VerifyAttempt.success.is_(False), VerifyAttempt.at > since)) or 0
    if failed >= MAX_FAILED_VERIFY:
        raise ApiError(429, "too_many_attempts", "Too many wrong codes. Wait 15 minutes and try again.")
    try:
        code = parse_code(raw_code)
        row = db.scalar(select(DealCode).where(DealCode.code_hash == hash_code(code)))
        offer = db.get(Offer, row.offer_id) if row else None
        # Someone else's code looks exactly like a code that does not exist.
        if offer is None or offer.dealer_id != dealer.id:
            raise ApiError(404, "invalid_code", "This code is not valid. Check it and try again.")
    except ApiError:
        db.add(VerifyAttempt(dealer_id=dealer.id, at=clock.now(), success=False))
        db.commit()
        raise
    db.add(VerifyAttempt(dealer_id=dealer.id, at=clock.now(), success=True))
    db.commit()
    return offer_view(db, offer)


def get_offer(db: Session, dealer: User, offer_id: str) -> dict:
    offer = db.scalar(select(Offer).where(Offer.id == offer_id, Offer.dealer_id == dealer.id))
    if offer is None:
        raise ApiError(404, "not_found", "Offer not found.")
    return offer_view(db, offer)


def _purchase_reference() -> str:
    suffix = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(6))
    return f"PC-{clock.now():%Y%m%d}-{suffix}"


def confirm_purchase(db: Session, dealer: User, offer_id: str, data: dict) -> dict:
    require_verified(dealer)
    offer = db.scalar(select(Offer).where(Offer.id == offer_id, Offer.dealer_id == dealer.id))
    if offer is None:
        raise ApiError(404, "not_found", "Offer not found.")
    status = offer_status(offer)
    if status == "used":
        raise ApiError(409, "already_confirmed", "This purchase is already confirmed.")
    if status == "expired":
        raise ApiError(409, "offer_expired", "This offer has expired and cannot be processed.")
    fields = validate_purchase(data)
    if data["amount"] != offer.approved_price:
        fields["amount"] = f"The sale amount must equal the approved price of {offer.approved_price}."
    elif not fields.get("purchaseDate"):
        # Dealers enter their local date. UTC+14 is the furthest-ahead timezone, so anything later is truly in
        # the future; one day of slack before the offer date covers timezones behind UTC.
        latest = (clock.now() + timedelta(hours=14)).date().isoformat()
        earliest = (offer.created_at - timedelta(days=1)).date().isoformat()
        if data["purchase_date"] > latest:
            fields["purchaseDate"] = "The purchase date cannot be in the future."
        elif data["purchase_date"] < earliest:
            fields["purchaseDate"] = "The purchase date cannot be before the offer was approved."
    if fields:
        code = "amount_mismatch" if "amount" in fields and len(fields) == 1 else "invalid_input"
        raise ApiError(422, code, "Check the transaction details.", fields)
    if db.scalar(select(Purchase.id).where(Purchase.dealer_id == dealer.id,
                                           Purchase.transaction_ref == data["transaction_ref"].strip())):
        raise ApiError(409, "duplicate_transaction", "This transaction reference was already used for another sale.")

    if db.scalar(select(Purchase.id).where(Purchase.offer_id == offer.id)):
        raise ApiError(409, "already_confirmed", "This purchase is already confirmed.")

    code_row = db.scalar(select(DealCode).where(DealCode.offer_id == offer.id))
    for _ in range(5):  # retry on the (very unlikely) reference collision
        try:
            purchase = Purchase(
                reference=_purchase_reference(), offer_id=offer.id, dealer_id=dealer.id,
                transaction_ref=data["transaction_ref"].strip(), invoice_number=data["invoice_number"].strip(),
                amount=data["amount"], purchase_date=data["purchase_date"],
                product_detail=data["product_detail"].strip(), notes=(data.get("notes") or "").strip(),
                confirmed_at=clock.now())
            db.add(purchase)
            offer.status = "used"
            if code_row:
                code_row.used_at = clock.now()
            db.commit()  # purchase, offer status and code usage are saved together or not at all
            return purchase_view(purchase)
        except IntegrityError:
            db.rollback()
            if db.scalar(select(Purchase.id).where(Purchase.offer_id == offer_id)):
                raise ApiError(409, "already_confirmed", "This purchase is already confirmed.") from None
            if db.scalar(select(Purchase.id).where(Purchase.dealer_id == dealer.id,
                                                   Purchase.transaction_ref == data["transaction_ref"].strip())):
                raise ApiError(409, "duplicate_transaction",
                               "This transaction reference was already used for another sale.") from None
            offer = db.scalar(select(Offer).where(Offer.id == offer_id, Offer.dealer_id == dealer.id))  # type: ignore[assignment]
            code_row = db.scalar(select(DealCode).where(DealCode.offer_id == offer_id))
    raise ApiError(500, "server_error", "Could not generate a purchase reference. Try again.")
