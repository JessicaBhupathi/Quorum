
from datetime import datetime, timedelta

from backend.app.database import SessionLocal
from backend.app.models import Pool, PoolMember, Product, User

db = SessionLocal()

try:
    # Get sample users and product
    dealer = db.query(User).filter_by(email="dealer@example.com").first()
    buyer1 = db.query(User).filter_by(email="arun@example.com").first()
    buyer2 = db.query(User).filter_by(email="priya@example.com").first()
    product = db.query(Product).filter_by(
        product_name="Wireless Mouse"
    ).first()

    if not all([dealer, buyer1, buyer2, product]):
        raise ValueError("Sample users or product not found. Seed the database first.")

    # Create a buying pool
    pool = Pool(
        product_id=product.product_id,
        product_name=product.product_name,
        category=product.category,
        created_by=buyer1.user_id,
        target_qty=10,
        joined_qty=0,
        base_price=product.original_price,
        deadline=datetime.now() + timedelta(days=7),
        status="open"
    )

    db.add(pool)
    db.commit()
    db.refresh(pool)

    # Add buyers to the pool
    members = [
        PoolMember(pool_id=pool.pool_id, user_id=buyer1.user_id),
        PoolMember(pool_id=pool.pool_id, user_id=buyer2.user_id)
    ]

    db.add_all(members)
    pool.joined_qty = len(members)
    db.commit()

    print("Buying pool created successfully!")
    print("Pool ID:", pool.pool_id)
    print("Product:", pool.product_name)
    print("Category:", pool.category)
    print("Joined quantity:", pool.joined_qty)
    print("Target quantity:", pool.target_qty)
    print("Base price:", pool.base_price)
    print("Status:", pool.status)

except Exception as e:
    db.rollback()
    print("Error:", e)

finally:
    db.close()
