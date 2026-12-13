
from backend.app.database import SessionLocal
from backend.app.models import Pool, PoolMember

db = SessionLocal()

try:
    # Get the existing product
    product_id = 1

    # Create a buying pool
    pool = Pool(
        product_id=product_id,
        created_by=2,
        target_buyers=10,
        current_buyers=0,
        status="open"
    )

    db.add(pool)
    db.commit()
    db.refresh(pool)

    # Add Arun to the pool
    member1 = PoolMember(
        pool_id=pool.pool_id,
        user_id=2
    )

    # Add Priya to the pool
    member2 = PoolMember(
        pool_id=pool.pool_id,
        user_id=3
    )

    db.add_all([member1, member2])

    # Update buyer count
    pool.current_buyers = 2

    db.commit()

    print("Buying pool created successfully!")
    print("Pool ID:", pool.pool_id)
    print("Current buyers:", pool.current_buyers)
    print("Target buyers:", pool.target_buyers)

except Exception as e:
    db.rollback()
    print("Error:", e)

finally:
    db.close()
