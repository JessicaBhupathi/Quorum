from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Request, Response
from sqlalchemy.orm import Session

from . import services as svc
from .config import get_settings
from .errors import ApiError
from .models import Bid, Pool, User
from .schemas import BidIn, LoginIn, PurchaseIn, RegisterIn, SettingsIn, VerifyIn

COOKIE = "bb_session"
router = APIRouter(prefix="/api/v1")


def get_session(request: Request):  # type: ignore[no-untyped-def]
    yield from request.app.state.db.session()


Db = Annotated[Session, Depends(get_session)]


def current_user(db: Db, token: Annotated[str | None, Cookie(alias=COOKIE)] = None) -> User:
    user = svc.user_for_token(db, token)
    if user is None:
        raise ApiError(401, "unauthorized", "Sign in to continue.")
    return user


def require_dealer(user: Annotated[User, Depends(current_user)]) -> User:
    if user.role != "dealer":
        raise ApiError(403, "forbidden", "This area is for dealers.")
    return user


def require_admin(user: Annotated[User, Depends(current_user)]) -> User:
    if user.role != "admin":
        raise ApiError(403, "forbidden", "This area is for admins.")
    return user


Dealer = Annotated[User, Depends(require_dealer)]
Admin = Annotated[User, Depends(require_admin)]


# ---------------------------------------------------------------- serialisers
def dealer_json(u: User) -> dict:
    return {"id": u.id, "businessName": u.business_name, "ownerName": u.owner_name, "phone": u.phone,
            "email": u.email, "city": u.city, "gstin": u.gstin, "verified": u.verified,
            "createdAt": svc.clock.iso(u.created_at)}


def pool_json(p: Pool) -> dict:
    return {"id": p.id, "title": p.title, "category": p.category, "brand": p.brand, "city": p.city,
            "standardPrice": p.standard_price, "deposit": p.deposit, "memberCount": p.member_count,
            "minBuyers": p.min_buyers, "maxBuyers": p.max_buyers, "closesAt": svc.clock.iso(p.closes_at),
            "status": p.status}


def bid_json(b: Bid) -> dict:
    return {"id": b.id, "poolId": b.pool_id, "dealerId": b.dealer_id, "stockConfirmed": b.stock_confirmed,
            "status": b.status, "submittedAt": svc.clock.iso(b.submitted_at),
            "tiers": [{"minBuyers": t.min_buyers, "price": t.price} for t in b.tiers]}


def bid_with_pool_json(b: Bid) -> dict:
    return {**bid_json(b), "pool": pool_json(b.pool)}


# ---------------------------------------------------------------------- public
@router.get("/health")
def health() -> dict:
    return {"status": "ok"}


@router.get("/public/settings")
def public_settings(db: Db) -> dict:
    return {"registrationEnabled": svc.registration_enabled(db)}


# ------------------------------------------------------------------------ auth
@router.post("/auth/register-dealer", status_code=201)
def register(body: RegisterIn, response: Response, db: Db) -> dict:
    user = svc.register_dealer(db, body.model_dump())
    _, token = svc.login(db, user.email, body.password)
    _set_cookie(response, token)
    return dealer_json(user)


@router.post("/auth/login")
def login(body: LoginIn, response: Response, db: Db) -> dict:
    user, token = svc.login(db, body.email, body.password)
    _set_cookie(response, token)
    return {**dealer_json(user), "role": user.role}


@router.get("/auth/me")
def me(user: Annotated[User, Depends(current_user)]) -> dict:
    return {**dealer_json(user), "role": user.role}


@router.post("/auth/logout", status_code=204)
def logout(response: Response, db: Db, token: Annotated[str | None, Cookie(alias=COOKIE)] = None) -> Response:
    svc.logout(db, token)
    response.delete_cookie(COOKIE, path="/")
    response.status_code = 204
    return response


def _set_cookie(response: Response, token: str) -> None:
    s = get_settings()
    response.set_cookie(COOKIE, token, httponly=True, samesite="lax", secure=s.cookie_secure,
                        max_age=s.session_hours * 3600, path="/")


# ----------------------------------------------------------------------- admin
@router.patch("/admin/settings")
def admin_settings(body: SettingsIn, _a: Admin, db: Db) -> dict:
    svc.set_registration_enabled(db, body.dealer_registration_enabled)
    return {"registrationEnabled": body.dealer_registration_enabled}


@router.post("/admin/dealers/{dealer_id}/verify")
def admin_verify(dealer_id: str, _a: Admin, db: Db) -> dict:
    return dealer_json(svc.verify_dealer(db, dealer_id))


# ---------------------------------------------------------------------- dealer
@router.get("/dealer/pools")
def pools(_d: Dealer, db: Db, category: str | None = None, city: str | None = None) -> list[dict]:
    return [pool_json(p) for p in svc.list_pools(db, category, city)]


@router.get("/dealer/pools/{pool_id}")
def pool(pool_id: str, _d: Dealer, db: Db) -> dict:
    return pool_json(svc.get_pool(db, pool_id))


@router.post("/dealer/pools/{pool_id}/bids", status_code=201)
def submit_bid(pool_id: str, body: BidIn, dealer: Dealer, db: Db) -> dict:
    return bid_json(svc.submit_bid(db, dealer, pool_id, body.prices, body.stock_confirmed))


@router.get("/dealer/bids")
def bids(dealer: Dealer, db: Db) -> list[dict]:
    return [bid_with_pool_json(b) for b in svc.list_bids(db, dealer)]


@router.get("/dealer/bids/{bid_id}")
def bid(bid_id: str, dealer: Dealer, db: Db) -> dict:
    return bid_with_pool_json(svc.get_bid(db, dealer, bid_id))


@router.api_route("/dealer/bids/{bid_id}", methods=["PUT", "PATCH", "DELETE"])
def bid_is_immutable(bid_id: str, dealer: Dealer, db: Db) -> dict:
    svc.get_bid(db, dealer, bid_id)  # someone else's bid is a 404, never a hint that it exists
    raise ApiError(409, "bid_immutable", "A submitted bid is sealed and cannot be changed or withdrawn.")


@router.post("/dealer/verify-code")
def verify_code(body: VerifyIn, dealer: Dealer, db: Db) -> dict:
    return svc.verify_code(db, dealer, body.code)


@router.get("/dealer/offers/{offer_id}")
def offer(offer_id: str, dealer: Dealer, db: Db) -> dict:
    return svc.get_offer(db, dealer, offer_id)


@router.post("/dealer/offers/{offer_id}/purchase", status_code=201)
def purchase(offer_id: str, body: PurchaseIn, dealer: Dealer, db: Db) -> dict:
    return svc.confirm_purchase(db, dealer, offer_id, body.model_dump())
