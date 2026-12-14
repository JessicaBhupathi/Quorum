
from datetime import datetime

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app import models
from backend.app.dealer_models import DealerBid, DealerBidTier
from backend.app.dealer_auth import current_dealer


router = APIRouter(prefix="/api/v1/dealer", tags=["Dealer"])


class BidInput(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid")

    prices: dict[str, int]
    stock_confirmed: bool


def fail(status: int, code: str, message: str):
    raise HTTPException(
        status_code=status,
        detail={"code": code, "message": message},
    )


def check_csrf(value: str | None):
    if value != "bulkbuy":
        fail(403, "csrf_failed", "Invalid request. Please refresh and try again.")


def get_pool_data(db: Session, pool: models.Pool):
    product = db.get(models.Product, pool.product_id)

    if product is None:
        fail(404, "not_found", "Pool product not found.")

    return {
        "id": str(pool.pool_id),
        "title": product.product_name,
        "category": product.category or "Other",
        "brand": None,
        "city": pool.city or "",
        "standardPrice": int(round(product.original_price)),
        "deposit": pool.deposit,
        "memberCount": pool.current_buyers or 0,
        "minBuyers": pool.min_buyers,
        "maxBuyers": pool.target_buyers,
        "closesAt": pool.closes_at.isoformat() if pool.closes_at else "",
        "status": pool.status,
    }


# def get_bid_data(db: Session, bid: DealerBid):
#     tiers = db.scalars(
#         select(DealerBidTier)
#         .where(DealerBidTier.bid_id == bid.bid_id)
#         .order_by(DealerBidTier.min_buyers)
#     ).all()

#     return {
#         "id": str(bid.bid_id),
#         "poolId": str(bid.pool_id),
#         "dealerId": str(bid.dealer_id),
#         "stockConfirmed": bid.stock_confirmed,
#         "status": bid.status,
#         "submittedAt": bid.submitted_at.isoformat() if bid.submitted_at else "",
#         "tiers": [
#             {"minBuyers": tier.min_buyers, "price": tier.price}
#             for tier in tiers
#         ],
#     }


def get_bid_data(db: Session, bid: DealerBid):
    tiers = db.scalars(
        select(DealerBidTier)
        .where(DealerBidTier.bid_id == bid.bid_id)
        .order_by(DealerBidTier.min_buyers)
    ).all()

    pool = db.get(models.Pool, bid.pool_id)

    if pool is None:
        fail(404, "not_found", "Bid pool not found.")

    return {
        "id": str(bid.bid_id),
        "poolId": str(bid.pool_id),
        "dealerId": str(bid.dealer_id),
        "stockConfirmed": bid.stock_confirmed,
        "status": bid.status,
        "submittedAt": bid.submitted_at.isoformat() if bid.submitted_at else "",
        "tiers": [
            {
                "minBuyers": tier.min_buyers,
                "price": tier.price
            }
            for tier in tiers
        ],
        "pool": get_pool_data(db, pool)
    }


@router.get("/pools")
def list_pools(
    category: str | None = None,
    city: str | None = None,
    db: Session = Depends(get_db),
    dealer=Depends(current_dealer),
):
    now = datetime.utcnow()

    query = select(models.Pool).where(
        models.Pool.status.in_(["open", "bidding"]),
        models.Pool.closes_at.is_not(None),
        models.Pool.closes_at > now,
    )

    if category:
        query = query.join(
            models.Product,
            models.Pool.product_id == models.Product.product_id,
        ).where(models.Product.category == category)

    if city:
        query = query.where(models.Pool.city == city)

    pools = db.scalars(query.order_by(models.Pool.closes_at)).all()
    return [get_pool_data(db, pool) for pool in pools]


@router.get("/pools/{pool_id}")
def get_pool(
    pool_id: int,
    db: Session = Depends(get_db),
    dealer=Depends(current_dealer),
):
    pool = db.get(models.Pool, pool_id)

    if pool is None:
        fail(404, "not_found", "Pool not found.")

    return get_pool_data(db, pool)


@router.post("/pools/{pool_id}/bids", status_code=201)
def submit_bid(
    pool_id: int,
    body: BidInput,
    x_requested_with: str | None = Header(
        default=None, alias="X-Requested-With"
    ),
    db: Session = Depends(get_db),
    dealer=Depends(current_dealer),
):
    check_csrf(x_requested_with)

    user, profile = dealer

    if not profile.verified:
        fail(403, "not_verified", "Your dealer account is awaiting verification.")

    pool = db.get(models.Pool, pool_id)

    if pool is None:
        fail(404, "not_found", "Pool not found.")

    now = datetime.utcnow()

    if (
        pool.status not in ("open", "bidding")
        or pool.closes_at is None
        or pool.closes_at <= now
    ):
        fail(409, "pool_closed", "This pool is no longer accepting bids.")

    existing = db.scalar(
        select(DealerBid).where(
            DealerBid.pool_id == pool_id,
            DealerBid.dealer_id == user.user_id,
        )
    )

    if existing:
        fail(409, "already_bid", "You have already submitted a bid for this pool.")

    product = db.get(models.Product, pool.product_id)

    if product is None:
        fail(404, "not_found", "Pool product not found.")

    standard = int(round(product.original_price))
    prices = body.prices
    errors = {}

    if set(prices) != {"5", "10", "15", "20"}:
        fail(
            422,
            "invalid_bid",
            "Provide a price for exactly 5, 10, 15 and 20 buyers.",
        )

    for tier in (5, 10, 15, 20):
        price = prices[str(tier)]

        if isinstance(price, bool) or not isinstance(price, int) or not 1 <= price <= 100_000_000:
            errors[str(tier)] = "Use a whole rupee amount."
        elif price > standard:
            errors[str(tier)] = "Must not be above the standard price."

    for small, big in zip((5, 10, 15), (10, 15, 20)):
        if str(small) in errors or str(big) in errors:
            continue
        if prices[str(big)] > prices[str(small)]:
            errors[str(big)] = (
                f"Must be the same as or lower than the {small}-buyer price."
            )

    if "20" not in errors and prices["20"] >= standard:
        errors["20"] = "The 20-buyer price must be below the standard price."

    if not body.stock_confirmed:
        errors["stockConfirmed"] = "Confirm stock for the full pool."

    if errors:
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_bid", "errors": errors},
        )

    bid = DealerBid(
        pool_id=pool_id,
        dealer_id=user.user_id,
        stock_confirmed=True,
        status="sealed",
        submitted_at=now,
    )

    bid_tiers = [
        DealerBidTier(min_buyers=tier, price=prices[str(tier)])
        for tier in (5, 10, 15, 20)
    ]

    try:
        db.add(bid)
        db.flush()

        for tier in bid_tiers:
            tier.bid_id = bid.bid_id
            db.add(tier)

        db.commit()
        db.refresh(bid)

    except IntegrityError:
        db.rollback()
        fail(409, "already_bid", "A bid already exists for this pool.")

    return get_bid_data(db, bid)


@router.get("/bids")
def list_my_bids(
    db: Session = Depends(get_db),
    dealer=Depends(current_dealer),
):
    user, profile = dealer

    bids = db.scalars(
        select(DealerBid)
        .where(DealerBid.dealer_id == user.user_id)
        .order_by(DealerBid.submitted_at.desc())
    ).all()

    return [get_bid_data(db, bid) for bid in bids]


@router.get("/bids/{bid_id}")
def get_my_bid(
    bid_id: int,
    db: Session = Depends(get_db),
    dealer=Depends(current_dealer),
):
    user, profile = dealer

    bid = db.scalar(
        select(DealerBid).where(
            DealerBid.bid_id == bid_id,
            DealerBid.dealer_id == user.user_id,
        )
    )

    if bid is None:
        fail(404, "not_found", "Bid not found.")

    return get_bid_data(db, bid)


@router.put("/bids/{bid_id}")
@router.patch("/bids/{bid_id}")
@router.delete("/bids/{bid_id}")
def immutable_bid(
    bid_id: int,
    db: Session = Depends(get_db),
    dealer=Depends(current_dealer),
):
    user, profile = dealer

    bid = db.scalar(
        select(DealerBid).where(
            DealerBid.bid_id == bid_id,
            DealerBid.dealer_id == user.user_id,
        )
    )

    if bid is None:
        fail(404, "not_found", "Bid not found.")

    fail(409, "bid_immutable", "Submitted bids cannot be edited or deleted.")
