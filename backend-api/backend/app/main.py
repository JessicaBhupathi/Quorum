from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import inspect, text

from backend.app.database import Base, engine, get_db, SessionLocal
from backend.app import models, schemas
from backend.app.services.auth_service import hash_password, verify_password
from backend.app.services.price_service import calculate_final_price
from backend.app.security import create_access_token
from backend.app.dependencies import require_role
from backend.app.routes.offer_routes import router as offer_router


# ---------------- DATABASE SETUP AND MIGRATION ----------------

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


# ---------------- CORS ----------------

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------- DEFAULT ADMIN ----------------

@app.on_event("startup")
def seed_default_admin():
    db = SessionLocal()
    try:
        admin = db.query(models.User).filter(
            models.User.email == "admin@quorum.com"
        ).first()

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


# ---------------- HOME ----------------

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

    if user.role not in ["buyer", "dealer"]:
        raise HTTPException(
            status_code=400,
            detail="Invalid role"
        )

    new_user = models.User(
        name=user.name,
        email=user.email,
        password_hash=hash_password(user.password),
        role=user.role,
        business_name=user.business_name,
        gst_number=user.gst_number,
        status="pending" if user.role == "dealer" else "verified"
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
def login_user(
    credentials: schemas.UserLogin,
    db: Session = Depends(get_db)
):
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


@app.get("/api/admin/pools")
def get_admin_pools(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    pools = db.query(models.Pool).order_by(
        models.Pool.pool_id.desc()
    ).all()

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
            "target_buyers": pool.target_qty,
            "current_buyers": pool.joined_qty,
            "base_price": pool.base_price,
            "deadline": pool.deadline,
            "status": pool.status,
            **price_details
        })

    return result


@app.patch("/api/admin/dealers/{dealer_id}/verify")
def update_dealer_status(
    dealer_id: int,
    update_data: dict,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    new_status = update_data.get("status")

    if new_status not in ["verified", "rejected"]:
        raise HTTPException(
            status_code=400,
            detail="Status must be verified or rejected"
        )

    dealer = db.query(models.User).filter(
        models.User.user_id == dealer_id,
        models.User.role == "dealer"
    ).first()

    if not dealer:
        raise HTTPException(
            status_code=404,
            detail="Dealer not found"
        )

    dealer.status = new_status

    try:
        db.commit()
        db.refresh(dealer)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not update dealer status"
        )

    return {
        "message": f"Dealer {new_status} successfully",
        "dealer_id": dealer.user_id,
        "status": dealer.status
    }


@app.get("/api/admin/bids", response_model=list[schemas.BidResponse])
def get_admin_bids(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    return db.query(models.Bid).order_by(
        models.Bid.bid_id.desc()
    ).all()


@app.patch("/api/admin/bids/{bid_id}/approve")
def approve_bid(
    bid_id: int,
    update_data: dict,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("admin"))
):
    bid = db.query(models.Bid).filter(
        models.Bid.bid_id == bid_id
    ).first()

    if not bid:
        raise HTTPException(
            status_code=404,
            detail="Bid not found"
        )

    if bid.status != "pending":
        raise HTTPException(
            status_code=400,
            detail="Only pending bids can be approved"
        )

    pool = db.query(models.Pool).filter(
        models.Pool.pool_id == bid.pool_id
    ).first()

    try:
        # The dealer's tier price is the approved final price.
        bid.approved_final_price = bid.offered_price
        bid.status = "approved"

        other_bids = db.query(models.Bid).filter(
            models.Bid.pool_id == bid.pool_id,
            models.Bid.bid_id != bid_id,
            models.Bid.status == "pending"
        ).all()

        for other_bid in other_bids:
            other_bid.status = "rejected"

        if pool:
            pool.status = "published"

        db.commit()
        db.refresh(bid)

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not approve bid"
        )

    return {
        "message": "Bid approved successfully",
        "bid": schemas.BidResponse.model_validate(bid),
        "approved_final_price": bid.approved_final_price,
        "pool_status": pool.status if pool else None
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
        status="open"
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

    existing_member = db.query(models.PoolMember).filter(
        models.PoolMember.pool_id == pool_id,
        models.PoolMember.user_id == current_user.user_id
    ).first()

    if existing_member:
        raise HTTPException(
            status_code=409,
            detail="Buyer has already joined this pool"
        )

    try:
        member = models.PoolMember(
            pool_id=pool_id,
            user_id=current_user.user_id
        )

        db.add(member)
        pool.joined_qty += 1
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


# ---------------- DEALER ----------------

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

    if pool.status != "open":
        raise HTTPException(
            status_code=400,
            detail="Bids can only be submitted for open pools"
        )

    if bid_data.min_qty > pool.target_qty:
        raise HTTPException(
            status_code=400,
            detail="Minimum quantity cannot exceed pool target"
        )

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


@app.get("/api/dealer/bids", response_model=list[schemas.BidResponse])
def get_dealer_bids(
    pool_id: int = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("dealer"))
):
    query = db.query(models.Bid).filter(
        models.Bid.dealer_id == current_user.user_id
    )

    if pool_id is not None:
        query = query.filter(models.Bid.pool_id == pool_id)

    return query.order_by(models.Bid.bid_id.desc()).all()


@app.get("/api/dealer/products")
def get_dealer_products(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_role("dealer"))
):
    products = db.query(models.Product).all()

    return [
        {
            "product_id": product.product_id,
            "product_name": product.product_name,
            "original_price": product.original_price,
            "stock": product.stock
        }
        for product in products
    ]