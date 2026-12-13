
from fastapi import FastAPI, Depends
from sqlalchemy.orm import Session

from backend.app.database import Base, engine, get_db
from backend.app import models

# Create database tables
Base.metadata.create_all(bind=engine)

# Initialize FastAPI
app = FastAPI(
    title="Quorum Backend API",
    description="Backend server for the Quorum group buying platform",
    version="1.0.0"
)

@app.get("/")
def home():
    return {
        "message": "Quorum Backend API is running!"
    }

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

    return [
        {
            "pool_id": pool.pool_id,
            "product_id": pool.product_id,
            "target_buyers": pool.target_buyers,
            "current_buyers": pool.current_buyers,
            "status": pool.status
        }
        for pool in pools
    ]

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
