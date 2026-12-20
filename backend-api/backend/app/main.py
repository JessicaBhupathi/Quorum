import time
from datetime import datetime
from fastapi import FastAPI, Depends, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from backend.app.dealer_routes import router as dealer_router
from backend.app.dealer_auth import router as dealer_auth_router
from sqlalchemy.orm import Session
from sqlalchemy import inspect, text

from backend.app.database import Base, engine, get_db, SessionLocal
from backend.app import models, schemas
from backend.app import dealer_models
from backend.app.services.auth_service import hash_password, verify_password
from backend.app.services.price_service import calculate_final_price
from backend.app.security import create_access_token
from backend.app.dependencies import get_current_user, require_role
from backend.app.routes.offer_routes import router as offer_router

Base.metadata.create_all(bind=engine)


def run_database_migrations():
    inspector = inspect(engine)

    pool_columns = {
        column["name"]
        for column in inspector.get_columns("pools")
    }

    bid_columns = {
        column["name"]
        for column in inspector.get_columns("bids")
    }

    with engine.begin() as connection:
        if "location" not in pool_columns:
            connection.execute(
                text("ALTER TABLE pools ADD COLUMN location VARCHAR(150)")
            )

        if "city" not in pool_columns:
            connection.execute(
                text("ALTER TABLE pools ADD COLUMN city VARCHAR(100)")
            )

        if "deposit" not in pool_columns:
            connection.execute(
                text("ALTER TABLE pools ADD COLUMN deposit INTEGER NOT NULL DEFAULT 0")
            )

        if "min_buyers" not in pool_columns:
            connection.execute(
                text("ALTER TABLE pools ADD COLUMN min_buyers INTEGER NOT NULL DEFAULT 5")
            )

        if "closes_at" not in pool_columns:
            connection.execute(
                text("ALTER TABLE pools ADD COLUMN closes_at DATETIME")
            )

        if "approved_final_price" not in bid_columns:
            connection.execute(
                text("ALTER TABLE bids ADD COLUMN approved_final_price FLOAT")
            )

        # Preserve the original price for bids that were already approved.
        connection.execute(
            text("""
                UPDATE bids
                SET approved_final_price = offered_price
                WHERE status = 'approved'
                AND approved_final_price IS NULL
            """)
        )


run_database_migrations()


app = FastAPI(
    title="Quorum Backend API",
    description="Backend server for the Quorum group buying platform",
    version="1.0.0"
)

app.include_router(offer_router)
app.include_router(dealer_auth_router)
app.include_router(dealer_router)

# ---------------- CORS ----------------

# Enable CORS so frontend modules (Live Server) can call FastAPI
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------- RATE LIMITING (429) ----------------

RATE_LIMIT_STORE = {}
RATE_LIMIT_MAX_REQUESTS = 30
RATE_LIMIT_WINDOW_SECONDS = 60


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    client_ip = request.client.host if request.client else "unknown"
    now = time.time()
    timestamps = RATE_LIMIT_STORE.get(client_ip, [])
    timestamps = [t for t in timestamps if now - t < RATE_LIMIT_WINDOW_SECONDS]

    if len(timestamps) >= RATE_LIMIT_MAX_REQUESTS:
        return JSONResponse(
            status_code=429,
            content={"detail": "Too many requests. Please slow down (rate limit: 30/min)."}
        )

    timestamps.append(now)
    RATE_LIMIT_STORE[client_ip] = timestamps
    return await call_next(request)


# ---------------- HELPERS ----------------

def log_admin_action(
    db: Session,
    admin_id: int,
    action: str,
    target_type: str = None,
    target_id: int = None,
    details: str = None
):
    entry = models.AuditLog(
        admin_id=admin_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        details=details
    )
    db.add(entry)
    db.commit()


def pool_deadline_has_passed(pool: models.Pool) -> bool:
    if not pool or not pool.deadline:
        return False
    deadline = pool.deadline
    if not isinstance(deadline, datetime):
        deadline = datetime.fromisoformat(str(deadline))
    return deadline.date() <= datetime.now().date()


@app.on_event("startup")
def seed_default_admin():
    db = SessionLocal()
    try:
        admin = db.query(models.User).filter(models.User.email == "admin@quorum.com").first()
        if not admin:
            default_admin = models.User(
                name="Quorum Admin",
                email="admin@quorum.com",
                password_hash=hash_password("Admin12345"),
                role="admin",
                status="verified"
            )
            db.add(default_admin)
            db.commit()
    finally:
        db.close()

@app.get("/")
def home():
    return {"message": "Quorum Backend API is running!"}


# ---------------- AUTHENTICATION ----------------

@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register_user(
    user: schemas.UserRegister,
    db: Session = Depends(get_db)
):
    existing_user = db.query(models.User).filter(
        models.User.email == user.email
    ).first()

    if existing_user:
        raise HTTPException(
            status_code=400,
            detail="Email already registered"
        )

    role = (user.role or "").strip().lower()
    if role not in ["buyer", "dealer", "admin"]:
        raise HTTPException(
            status_code=400,
            detail="Invalid role. Must be buyer, dealer, or admin."
        )

    new_user = models.User(
        name=user.name,
        email=user.email,
        password_hash=hash_password(user.password),
        role=role,
        business_name=user.business_name,
        gst_number=user.gst_number,
        status="pending" if role == "dealer" else "verified"
    )

    try:
        db.add(new_user)
        db.commit()
        db.refresh(new_user)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Registration failed"
        )

    return {
        "message": "Registration successful",
        "user": schemas.UserResponse.model_validate(new_user)
    }


@app.post("/api/auth/login")
def login_user(credentials: schemas.UserLogin, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(
        models.User.email == credentials.email
    ).first()

    if not user or not verify_password(
        credentials.password, user.password_hash
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password"
        )

    if user.status != "verified":
        raise HTTPException(
            status_code=403,
            detail="Account is pending verification"
        )

    access_token = create_access_token(
        data={
            "sub": str(user.user_id),
            "role": user.role
        }
    )

    return {
        "message": "Login successful",
        "access_token": access_token,
        "token_type": "bearer",
        "user": schemas.UserResponse.model_validate(user)
    }


# ---------------- ADMIN ----------------

@app.get("/api/admin/users")
def get_users(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    users = db.query(models.User).all()

    return [
        {
            "user_id": user.user_id,
            "name": user.name,
            "email": user.email,
            "role": user.role,
            "business_name": user.business_name,
            "gst_number": user.gst_number,
            "status": user.status
        }
        for user in users
    ]


@app.patch("/api/admin/dealers/{dealer_id}/verify")
def verify_or_reject_dealer(
    dealer_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    new_status = (payload or {}).get("status", "").lower()
    if new_status not in ["verified", "rejected", "pending"]:
        raise HTTPException(
            status_code=400,
            detail="Status must be 'verified', 'rejected', or 'pending'"
        )

    dealer = db.query(models.User).filter(
        models.User.user_id == dealer_id,
        models.User.role == "dealer"
    ).first()
    if not dealer:
        raise HTTPException(status_code=404, detail="Dealer not found")

    dealer.status = new_status
    db.commit()
    db.refresh(dealer)

    log_admin_action(
        db,
        current_user.user_id,
        "VERIFY_DEALER",
        "dealer",
        dealer.user_id,
        f"Dealer {dealer.email} status set to {new_status}"
    )

    return {
        "message": f"Dealer status updated to {new_status}",
        "user_id": dealer.user_id,
        "status": dealer.status
    }


@app.get("/api/admin/pools")
def get_admin_pools(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    pools = db.query(models.Pool).all()
    result = []
    for pool in pools:
        price_details = calculate_final_price(pool.base_price, pool.joined_qty)
        result.append({
            "pool_id": pool.pool_id,
            "product_id": pool.product_id,
            "product_name": pool.product_name,
            "category": pool.category,
            "location": pool.location,
            "target_buyers": pool.target_qty,
            "current_buyers": pool.joined_qty,
            "deadline": pool.deadline,
            "status": pool.status,
            **price_details
        })
    return result


@app.post("/api/admin/pools", status_code=status.HTTP_201_CREATED)
def create_admin_pool(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    product_id = payload.get("product_id")
    product_name = (payload.get("product_name") or "").strip()
    category = (payload.get("category") or "General").strip()
    base_price = payload.get("base_price")
    target_qty = int(payload.get("target_qty") or 10)
    location = (payload.get("location") or "").strip() or None
    deadline_value = payload.get("deadline")
    try:
        deadline = datetime.fromisoformat(deadline_value) if deadline_value else None
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Deadline must be a valid ISO date or datetime")

    if product_id:
        product = db.query(models.Product).filter(models.Product.product_id == product_id).first()
        if not product:
            raise HTTPException(status_code=404, detail="Product not found")
        product_name = product.product_name
        category = product.category
        base_price = product.original_price
    elif not product_name or base_price is None:
        raise HTTPException(
            status_code=400,
            detail="Provide product_id or both product_name and base_price"
        )

    new_pool = models.Pool(
        product_id=product_id,
        product_name=product_name,
        category=category,
        location=location,
        created_by=current_user.user_id,
        target_qty=target_qty,
        joined_qty=1,
        base_price=float(base_price),
        deadline=deadline,
        status="open"
    )
    db.add(new_pool)
    db.commit()
    db.refresh(new_pool)

    log_admin_action(
        db,
        current_user.user_id,
        "CREATE_POOL",
        "pool",
        new_pool.pool_id,
        f"Created pool for {new_pool.product_name} (target {new_pool.target_qty})"
    )

    return {
        "message": "Pool created successfully",
        "pool_id": new_pool.pool_id,
        "product_name": new_pool.product_name,
        "category": new_pool.category,
        "location": new_pool.location,
        "target_qty": new_pool.target_qty,
        "joined_qty": new_pool.joined_qty,
        "base_price": new_pool.base_price,
        "deadline": new_pool.deadline,
        "status": new_pool.status
    }


@app.get("/api/admin/bids")
def get_all_admin_bids(
    pool_id: int = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    query = db.query(models.Bid)
    if pool_id is not None:
        query = query.filter(models.Bid.pool_id == pool_id)
    bids = query.order_by(models.Bid.bid_id.desc()).all()

    results = []
    for b in bids:
        pool = db.query(models.Pool).filter(models.Pool.pool_id == b.pool_id).first()
        is_revealed = pool_deadline_has_passed(pool)
        results.append({
            "bid_id": b.bid_id,
            "pool_id": b.pool_id,
            "dealer_id": b.dealer_id,
            "dealer_name": b.dealer_name,
            "offered_price": b.offered_price if is_revealed else None,
            "sealed": not is_revealed,
            "min_qty": b.min_qty,
            "delivery_days": b.delivery_days,
            "notes": b.notes if is_revealed else "Sealed until deadline",
            "status": b.status
        })
    return results


@app.patch("/api/admin/bids/{bid_id}/approve")
def approve_dealer_bid(
    bid_id: int,
    payload: dict = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    winning_bid = db.query(models.Bid).filter(models.Bid.bid_id == bid_id).first()
    if not winning_bid:
        raise HTTPException(status_code=404, detail="Bid not found")

    pool = db.query(models.Pool).filter(models.Pool.pool_id == winning_bid.pool_id).first()
    if not pool:
        raise HTTPException(status_code=404, detail="Pool not found")
    if not pool_deadline_has_passed(pool):
        raise HTTPException(
            status_code=409,
            detail="Bid amounts remain sealed until the pool deadline"
        )

    admin_note = (payload or {}).get("note", "").strip()
    if admin_note:
        existing_notes = winning_bid.notes or ""
        winning_bid.notes = f"{existing_notes} | Admin Note: {admin_note}".strip(" |")

    try:
        winning_bid.approved_final_price = winning_bid.offered_price
        winning_bid.status = "approved"
        pool.status = "published"

        other_bids = db.query(models.Bid).filter(
            models.Bid.pool_id == pool.pool_id,
            models.Bid.bid_id != bid_id,
            models.Bid.status == "pending"
        ).all()
        for b in other_bids:
            b.status = "rejected"

        db.commit()
        db.refresh(winning_bid)
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Could not approve bid")

    log_admin_action(
        db,
        current_user.user_id,
        "APPROVE_BID",
        "bid",
        winning_bid.bid_id,
        f"Approved bid #{winning_bid.bid_id} by {winning_bid.dealer_name} for pool #{pool.pool_id} at ₹{winning_bid.offered_price}"
    )

    return {
        "message": "Winning offer approved and published to buyers",
        "bid_id": winning_bid.bid_id,
        "pool_id": pool.pool_id,
        "pool_status": pool.status,
        "offered_price": winning_bid.offered_price,
        "approved_final_price": winning_bid.approved_final_price
    }


@app.get("/api/admin/offers")
def get_admin_published_offers(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    published_pools = db.query(models.Pool).filter(models.Pool.status == "published").all()
    offers = []

    for pool in published_pools:
        winning_bid = db.query(models.Bid).filter(
            models.Bid.pool_id == pool.pool_id,
            models.Bid.status == "approved"
        ).first()
        if not winning_bid:
            continue

        responses = db.query(models.OfferResponse).filter(
            models.OfferResponse.pool_id == pool.pool_id
        ).all()

        accepted_count = sum(1 for r in responses if r.response == "accepted")
        rejected_count = sum(1 for r in responses if r.response in ("declined", "rejected"))
        pending_count = max(0, (pool.joined_qty or 0) - accepted_count - rejected_count)

        offers.append({
            "pool_id": pool.pool_id,
            "product_name": pool.product_name,
            "base_price": pool.base_price,
            "joined_qty": pool.joined_qty,
            "bid_id": winning_bid.bid_id,
            "dealer_name": winning_bid.dealer_name,
            "offered_price": winning_bid.offered_price,
            "delivery_days": winning_bid.delivery_days,
            "notes": winning_bid.notes,
            "accepted_count": accepted_count,
            "rejected_count": rejected_count,
            "pending_count": pending_count
        })

    return offers


# ---------------- PUBLISHED OFFERS FOR BUYERS ----------------

@app.get("/api/buyer/offers")
def get_buyer_published_offers(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    published_pools = db.query(models.Pool).filter(models.Pool.status == "published").all()
    offers = []

    for pool in published_pools:
        winning_bid = db.query(models.Bid).filter(
            models.Bid.pool_id == pool.pool_id,
            models.Bid.status == "approved"
        ).first()
        if not winning_bid:
            continue

        my_resp = db.query(models.OfferResponse).filter(
            models.OfferResponse.pool_id == pool.pool_id,
            models.OfferResponse.buyer_id == current_user.user_id
        ).first()

        offers.append({
            "pool_id": pool.pool_id,
            "product_name": pool.product_name,
            "base_price": pool.base_price,
            "bid_id": winning_bid.bid_id,
            "dealer_name": winning_bid.dealer_name,
            "offered_price": winning_bid.offered_price,
            "delivery_days": winning_bid.delivery_days,
            "notes": winning_bid.notes,
            "my_decision": my_resp.response if my_resp else "pending"
        })

    return offers


@app.post("/api/buyer/offers/{pool_id}/respond")
def respond_to_published_offer(
    pool_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    decision = (payload or {}).get("decision", "").lower()
    if decision not in ["accepted", "rejected", "declined"]:
        raise HTTPException(status_code=400, detail="Decision must be 'accepted', 'declined', or 'rejected'")

    pool = db.query(models.Pool).filter(
        models.Pool.pool_id == pool_id,
        models.Pool.status == "published"
    ).first()
    if not pool:
        raise HTTPException(status_code=404, detail="Published offer not found for this pool")

    winning_bid = db.query(models.Bid).filter(
        models.Bid.pool_id == pool_id,
        models.Bid.status == "approved"
    ).first()
    if not winning_bid:
        raise HTTPException(status_code=404, detail="Approved offer not found")

    existing = db.query(models.OfferResponse).filter(
        models.OfferResponse.pool_id == pool_id,
        models.OfferResponse.buyer_id == current_user.user_id
    ).first()

    if existing:
        existing.response = decision
    else:
        db.add(models.OfferResponse(
            pool_id=pool_id,
            bid_id=winning_bid.bid_id,
            buyer_id=current_user.user_id,
            response=decision
        ))

    db.commit()
    return {
        "message": f"Offer {decision} by buyer",
        "pool_id": pool_id,
        "bid_id": winning_bid.bid_id,
        "buyer_id": current_user.user_id,
        "decision": decision
    }


# ---------------- BUYER ----------------

@app.get("/api/buyer/products")
def get_products(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    products = db.query(models.Product).all()

    return [
        {
            "product_id": product.product_id,
            "product_name": product.product_name,
            "description": product.description,
            "category": product.category,
            "original_price": product.original_price,
            "stock": product.stock
        }
        for product in products
    ]


@app.get("/api/buyer/pools")
def get_pools(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    pools = db.query(models.Pool).all()

    result = []

    for pool in pools:
        price_details = calculate_final_price(
            pool.base_price,
            pool.joined_qty
        )

        result.append({
            "pool_id": pool.pool_id,
            "product_id": pool.product_id,
            "product_name": pool.product_name,
            "category": pool.category,
            "location": pool.location,
            "deadline": pool.deadline,
            "target_buyers": pool.target_qty,
            "current_buyers": pool.joined_qty,
            "status": pool.status,
            **price_details
        })

    return result


@app.get("/api/buyer/joined-pools")
def get_joined_pools(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    joined_pools = db.query(
        models.PoolMember,
        models.Pool
    ).join(
        models.Pool,
        models.PoolMember.pool_id == models.Pool.pool_id
    ).filter(
        models.PoolMember.user_id == current_user.user_id
    ).order_by(
        models.PoolMember.joined_at.desc()
    ).all()

    result = []

    for member, pool in joined_pools:
        price_details = calculate_final_price(
            pool.base_price,
            pool.joined_qty
        )

        result.append({
            "pool_id": pool.pool_id,
            "product_id": pool.product_id,
            "product_name": pool.product_name,
            "category": pool.category,
            "location": pool.location,
            "target_qty": pool.target_qty,
            "joined_qty": pool.joined_qty,
            "base_price": pool.base_price,
            "deadline": pool.deadline,
            "status": pool.status,
            "joined_at": (
                member.joined_at.isoformat()
                if member.joined_at else None
            ),
            **price_details
        })

    return result


# ---------------- CREATE BUYING POOL ----------------

@app.post("/api/buyer/pools", status_code=201)
def create_pool(
    pool_data: schemas.PoolCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    product = db.query(models.Product).filter(
        models.Product.product_id == pool_data.product_id
    ).first()

    if not product:
        raise HTTPException(
            status_code=404,
            detail="Product not found"
        )

    # Create the buying pool using the logged-in buyer
    new_pool = models.Pool(
        product_id=product.product_id,
        product_name=product.product_name,
        category=product.category,
        location=pool_data.location,
        created_by=current_user.user_id,
        target_qty=pool_data.target_qty,
        joined_qty=1,
        base_price=product.original_price,
        deadline=pool_data.deadline,
        status="full" if pool_data.target_qty <= 1 else "open"
    )

    try:
        db.add(new_pool)
        db.commit()
        db.refresh(new_pool)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not create buying pool"
        )

    # Automatically add creator as first member
    creator_membership = models.PoolMember(
        pool_id=new_pool.pool_id,
        user_id=current_user.user_id
    )

    try:
        db.add(creator_membership)
        db.commit()
    except Exception:
        db.rollback()
        db.delete(new_pool)
        db.commit()
        raise HTTPException(
            status_code=500,
            detail="Could not add creator to the pool"
        )

    return {
        "message": "Buying pool created successfully",
        "pool_id": new_pool.pool_id,
        "product_name": new_pool.product_name,
        "location": new_pool.location,
        "target_qty": new_pool.target_qty,
        "joined_qty": new_pool.joined_qty,
        "base_price": new_pool.base_price,
        "deadline": new_pool.deadline,
        "status": new_pool.status
    }


# ---------------- JOIN BUYING POOL ----------------

@app.post("/api/buyer/pools/{pool_id}/join")
def join_pool(
    pool_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("buyer"))
):
    pool = db.query(models.Pool).filter(
        models.Pool.pool_id == pool_id
    ).first()

    if not pool:
        raise HTTPException(
            status_code=404,
            detail="Pool not found"
        )

    if pool.status != "open":
        raise HTTPException(
            status_code=400,
            detail="This pool is not open"
        )

    if pool.joined_qty >= pool.target_qty:
        raise HTTPException(
            status_code=400,
            detail="Pool is already full"
        )

    # Prevent duplicate joining
    existing_member = db.query(models.PoolMember).filter(
        models.PoolMember.pool_id == pool_id,
        models.PoolMember.user_id == current_user.user_id
    ).first()

    if existing_member:
        raise HTTPException(
            status_code=409,
            detail="Buyer has already joined this pool"
        )

    # Add buyer and update count
    try:
        member = models.PoolMember(
            pool_id=pool_id,
            user_id=current_user.user_id
        )

        db.add(member)
        pool.joined_qty += 1

        if pool.joined_qty >= pool.target_qty:
            pool.status = "full"

        db.commit()
        db.refresh(pool)

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not join pool"
        )

    return {
        "message": "Successfully joined buying pool",
        "pool_id": pool.pool_id,
        "user_id": current_user.user_id,
        "joined_qty": pool.joined_qty,
        "target_qty": pool.target_qty
    }


# ---------------- DEALER BID SUBMISSION ----------------

@app.post("/api/dealer/bids", status_code=201)
def submit_bid(
    bid_data: schemas.BidCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("dealer"))
):
    pool = db.query(models.Pool).filter(
        models.Pool.pool_id == bid_data.pool_id
    ).first()

    if not pool:
        raise HTTPException(
            status_code=404,
            detail="Pool not found"
        )

    if pool.status not in ("open", "full"):
        raise HTTPException(
            status_code=400,
            detail="Bids can only be submitted for open or full pools"
        )

    # Check minimum quantity
    if bid_data.min_qty > pool.target_qty:
        raise HTTPException(
            status_code=400,
            detail="Minimum quantity cannot exceed pool target"
        )

    # Create bid using the logged-in dealer
    new_bid = models.Bid(
        pool_id=pool.pool_id,
        dealer_id=current_user.user_id,
        dealer_name=current_user.business_name or current_user.name,
        offered_price=bid_data.offered_price,
        min_qty=bid_data.min_qty,
        delivery_days=bid_data.delivery_days,
        notes=bid_data.notes,
        status="pending"
    )

    try:
        db.add(new_bid)
        db.commit()
        db.refresh(new_bid)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not submit dealer bid"
        )

    return {
        "message": "Bid submitted successfully",
        "bid": schemas.BidResponse.model_validate(new_bid)
    }


# ---------------- DEALER BID RETRIEVAL ----------------

@app.get("/api/dealer/bids", response_model=list[schemas.BidResponse])
def get_dealer_bids(
    pool_id: int = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("dealer"))
):
    # Dealers can only view their own bids
    query = db.query(models.Bid).filter(
        models.Bid.dealer_id == current_user.user_id
    )

    if pool_id is not None:
        query = query.filter(models.Bid.pool_id == pool_id)

    bids = query.order_by(models.Bid.bid_id.desc()).all()

    return bids


# ---------------- DEALER PRODUCTS ----------------


@app.get("/api/dealer/products")
def get_dealer_products(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("dealer"))
):
    products = db.query(models.Product).filter(
        models.Product.dealer_id == current_user.user_id
    ).all()

    return [
        {
            "product_id": product.product_id,
            "product_name": product.product_name,
            "original_price": product.original_price,
            "stock": product.stock
        }
        for product in products
    ]


# ---------------- MEMBER 4: ADMIN GOVERNANCE APIS ----------------

@app.get("/api/admin/companies")
def get_companies(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    companies = db.query(models.Company).order_by(models.Company.company_id.desc()).all()
    return [
        {
            "company_id": c.company_id,
            "name": c.name,
            "category": c.category,
            "status": c.status,
            "created_at": c.created_at.isoformat() if c.created_at else None
        }
        for c in companies
    ]


@app.post("/api/admin/companies", status_code=status.HTTP_201_CREATED)
def create_company(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    name = (payload.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Company name is required")

    existing = db.query(models.Company).filter(models.Company.name == name).first()
    if existing:
        raise HTTPException(status_code=409, detail="Company already exists")

    company = models.Company(
        name=name,
        category=(payload.get("category") or "General").strip(),
        status=(payload.get("status") or "active").strip()
    )
    db.add(company)
    db.commit()
    db.refresh(company)

    log_admin_action(db, current_user.user_id, "CREATE_COMPANY", "company", company.company_id, f"Created company {company.name}")
    return {"message": "Company created", "company_id": company.company_id, "name": company.name}


@app.get("/api/admin/policies")
def get_policy_history(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    policies = db.query(models.PolicySetting).order_by(models.PolicySetting.version.desc()).all()
    return [
        {
            "policy_id": p.policy_id,
            "version": p.version,
            "main_pool_deposit_pct": p.main_pool_deposit_pct,
            "waitlist_deposit_pct": p.waitlist_deposit_pct,
            "dealer_advance_pct": p.dealer_advance_pct,
            "replacement_window_hours": p.replacement_window_hours,
            "sealed_exit_forfeiture_rule": p.sealed_exit_forfeiture_rule,
            "disclaimer_text": p.disclaimer_text,
            "created_at": p.created_at.isoformat() if p.created_at else None
        }
        for p in policies
    ]


@app.post("/api/admin/policies", status_code=status.HTTP_201_CREATED)
def update_policy(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    latest = db.query(models.PolicySetting).order_by(models.PolicySetting.version.desc()).first()
    next_version = (latest.version + 1) if latest else 1

    policy = models.PolicySetting(
        version=next_version,
        main_pool_deposit_pct=float(payload.get("main_pool_deposit_pct", 5.0)),
        waitlist_deposit_pct=float(payload.get("waitlist_deposit_pct", 2.5)),
        dealer_advance_pct=float(payload.get("dealer_advance_pct", 20.0)),
        replacement_window_hours=int(payload.get("replacement_window_hours", 24)),
        sealed_exit_forfeiture_rule=payload.get("sealed_exit_forfeiture_rule", "Deposit forfeited on exit after pool seals."),
        disclaimer_text=payload.get("disclaimer_text", "Standard Quorum group-buying terms apply."),
        updated_by=current_user.user_id
    )
    db.add(policy)
    db.commit()
    db.refresh(policy)

    log_admin_action(
        db,
        current_user.user_id,
        "UPDATE_POLICY",
        "policy",
        policy.policy_id,
        f"Policy v{policy.version}: main {policy.main_pool_deposit_pct}%, waitlist {policy.waitlist_deposit_pct}%"
    )
    return {"message": f"Policy v{policy.version} saved", "policy_id": policy.policy_id, "version": policy.version}


@app.get("/api/admin/waitlist")
def get_waitlist(
    pool_id: int = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    query = db.query(models.WaitingListEntry)
    if pool_id is not None:
        query = query.filter(models.WaitingListEntry.pool_id == pool_id)
    entries = query.order_by(models.WaitingListEntry.pool_id.asc(), models.WaitingListEntry.queue_position.asc()).all()
    return [
        {
            "waitlist_id": e.waitlist_id,
            "pool_id": e.pool_id,
            "buyer_id": e.buyer_id,
            "queue_position": e.queue_position,
            "deposit_amount": e.deposit_amount,
            "deposit_status": e.deposit_status,
            "invite_status": e.invite_status,
            "payment_deadline": e.payment_deadline.isoformat() if e.payment_deadline else None
        }
        for e in entries
    ]


@app.patch("/api/admin/waitlist/{waitlist_id}")
def update_waitlist_entry(
    waitlist_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    entry = db.query(models.WaitingListEntry).filter(models.WaitingListEntry.waitlist_id == waitlist_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Waiting list entry not found")

    if "invite_status" in payload:
        entry.invite_status = payload["invite_status"]
    if "deposit_status" in payload:
        entry.deposit_status = payload["deposit_status"]

    db.commit()
    db.refresh(entry)
    log_admin_action(
        db,
        current_user.user_id,
        "UPDATE_WAITLIST",
        "waitlist",
        entry.waitlist_id,
        f"invite={entry.invite_status}, deposit={entry.deposit_status}"
    )
    return {"message": "Waiting list entry updated", "waitlist_id": entry.waitlist_id}


@app.get("/api/admin/financials")
def get_admin_financials(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    entries = db.query(models.WaitingListEntry).all()
    deposits_collected = sum(e.deposit_amount for e in entries if e.deposit_status == "paid")
    deposits_refunded = sum(e.deposit_amount for e in entries if e.deposit_status == "refunded")
    forfeited_total = sum(e.deposit_amount for e in entries if e.deposit_status == "forfeited")

    return {
        "deposits_collected": round(deposits_collected, 2),
        "deposits_refunded": round(deposits_refunded, 2),
        "deposits_forfeited": round(forfeited_total, 2),
        "platform_revenue": 0.0,
        "dealer_advances_pending": 0.0
    }


@app.get("/api/admin/audit-logs")
def get_audit_logs(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    logs = db.query(models.AuditLog).order_by(models.AuditLog.log_id.desc()).all()
    return [
        {
            "id": log.log_id,
            "admin_id": log.admin_id,
            "action": log.action,
            "target_type": log.target_type,
            "target_id": log.target_id,
            "details": log.details,
            "created_at": log.created_at.isoformat() if log.created_at else None
        }
        for log in logs
    ]


# ---------------- ADMIN NOTIFICATION RELAY (DEALER <-> BUYER) ----------------

class NotificationCreate(BaseModel):
    direction: str  # "dealer_to_buyer" or "buyer_to_dealer"
    sender_email: str
    recipient_email: str
    title: str
    message: str


NOTIFICATIONS_DB = []


@app.post("/api/admin/notifications", status_code=status.HTTP_201_CREATED)
def send_admin_notification(
    payload: NotificationCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    if payload.direction not in ("dealer_to_buyer", "buyer_to_dealer"):
        raise HTTPException(
            status_code=400,
            detail="Direction must be 'dealer_to_buyer' or 'buyer_to_dealer'"
        )

    item = {
        "id": len(NOTIFICATIONS_DB) + 1,
        "direction": payload.direction,
        "sender_email": payload.sender_email.strip(),
        "recipient_email": payload.recipient_email.strip(),
        "title": payload.title.strip(),
        "message": payload.message.strip(),
        "status": "sent",
        "created_at": datetime.now().strftime("%Y-%m-%d %H:%M")
    }
    NOTIFICATIONS_DB.insert(0, item)

    log_admin_action(
        db,
        current_user.user_id,
        "RELAY_NOTIFICATION",
        "notification",
        item["id"],
        f"{item['direction']}: {item['sender_email']} -> {item['recipient_email']} ({item['title']})"
    )
    return {"message": "Notification sent successfully", "notification": item}


@app.get("/api/admin/notifications")
def list_admin_notifications(
    current_user: models.User = Depends(require_role("admin"))
):
    return NOTIFICATIONS_DB
