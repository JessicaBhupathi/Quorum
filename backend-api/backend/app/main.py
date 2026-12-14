from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from backend.app.database import Base, engine, get_db, SessionLocal
from backend.app import models, schemas
from backend.app.services.auth_service import hash_password, verify_password
from backend.app.services.price_service import calculate_final_price
from backend.app.security import create_access_token

# Create database tables
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Quorum Backend API",
    description="Backend server for the Quorum group buying platform",
    version="1.0.0"
)

# Enable CORS so frontend modules (Live Server) can call FastAPI
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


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
def get_users(db: Session = Depends(get_db)):
    users = db.query(models.User).all()

    return [
        {
            "user_id": user.user_id,
            "name": user.name,
            "email": user.email,
            "role": user.role
        }
        for user in users
    ]


# ---------------- BUYER ----------------

@app.get("/api/buyer/products")
def get_products(db: Session = Depends(get_db)):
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
def get_pools(db: Session = Depends(get_db)):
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
            "target_buyers": pool.target_qty,
            "current_buyers": pool.joined_qty,
            "status": pool.status,
            **price_details
        })

    return result


# ---------------- CREATE BUYING POOL ----------------

@app.post("/api/buyer/pools", status_code=201)
def create_pool(
    pool_data: schemas.PoolCreate,
    db: Session = Depends(get_db)
):
    product = db.query(models.Product).filter(
        models.Product.product_id == pool_data.product_id
    ).first()

    if not product:
        raise HTTPException(
            status_code=404,
            detail="Product not found"
        )

    buyer = db.query(models.User).filter(
        models.User.user_id == pool_data.created_by
    ).first()

    if not buyer or buyer.role != "buyer":
        raise HTTPException(
            status_code=404,
            detail="Valid buyer not found"
        )

    if buyer.status != "verified":
        raise HTTPException(
            status_code=403,
            detail="Buyer account is not verified"
        )

    new_pool = models.Pool(
        product_id=product.product_id,
        product_name=product.product_name,
        category=product.category,
        created_by=buyer.user_id,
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
        user_id=buyer.user_id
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
        "target_qty": new_pool.target_qty,
        "joined_qty": new_pool.joined_qty,
        "base_price": new_pool.base_price,
        "status": new_pool.status
    }


# ---------------- JOIN BUYING POOL ----------------

@app.post("/api/buyer/pools/{pool_id}/join")
def join_pool(
    pool_id: int,
    join_data: schemas.PoolJoin,
    db: Session = Depends(get_db)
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

    buyer = db.query(models.User).filter(
        models.User.user_id == join_data.user_id
    ).first()

    if not buyer or buyer.role != "buyer":
        raise HTTPException(
            status_code=404,
            detail="Valid buyer not found"
        )

    if buyer.status != "verified":
        raise HTTPException(
            status_code=403,
            detail="Buyer account is not verified"
        )

    existing_member = db.query(models.PoolMember).filter(
        models.PoolMember.pool_id == pool_id,
        models.PoolMember.user_id == join_data.user_id
    ).first()

    if existing_member:
        raise HTTPException(
            status_code=409,
            detail="Buyer has already joined this pool"
        )

    try:
        member = models.PoolMember(
            pool_id=pool_id,
            user_id=join_data.user_id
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
        "user_id": join_data.user_id,
        "joined_qty": pool.joined_qty,
        "target_qty": pool.target_qty
    }


# ---------------- DEALER BID SUBMISSION ----------------

@app.post("/api/dealer/bids", status_code=201)
def submit_bid(
    bid_data: schemas.BidCreate,
    db: Session = Depends(get_db)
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

    dealer = db.query(models.User).filter(
        models.User.user_id == bid_data.dealer_id
    ).first()

    if not dealer or dealer.role != "dealer":
        raise HTTPException(
            status_code=404,
            detail="Valid dealer not found"
        )

    if dealer.status != "verified":
        raise HTTPException(
            status_code=403,
            detail="Dealer account is not verified"
        )

    if bid_data.min_qty > pool.target_qty:
        raise HTTPException(
            status_code=400,
            detail="Minimum quantity cannot exceed pool target"
        )

    new_bid = models.Bid(
        pool_id=pool.pool_id,
        dealer_id=dealer.user_id,
        dealer_name=dealer.business_name or dealer.name,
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
    dealer_id: int = None,
    pool_id: int = None,
    db: Session = Depends(get_db)
):
    query = db.query(models.Bid)

    if dealer_id is not None:
        query = query.filter(models.Bid.dealer_id == dealer_id)

    if pool_id is not None:
        query = query.filter(models.Bid.pool_id == pool_id)

    bids = query.order_by(models.Bid.bid_id.desc()).all()

    return bids


# ---------------- DEALER ----------------

@app.get("/api/dealer/products")
def get_dealer_products(db: Session = Depends(get_db)):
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
