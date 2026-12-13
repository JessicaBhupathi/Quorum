
from backend.app.database import SessionLocal
from backend.app.models import User, Product, Pool, PoolMember

db = SessionLocal()

try:
    print("\n--- USERS ---")
    users = db.query(User).all()

    for user in users:
        print(user.user_id, user.name, user.email, user.role)

    print("\n--- PRODUCTS ---")
    products = db.query(Product).all()

    for product in products:
        print(
            product.product_id,
            product.product_name,
            product.original_price,
            product.stock
        )

    print("\n--- BUYING POOLS ---")
    pools = db.query(Pool).all()

    for pool in pools:
        print(
            "Pool ID:", pool.pool_id,
            "| Product ID:", pool.product_id,
            "| Current Buyers:", pool.current_buyers,
            "| Target Buyers:", pool.target_buyers,
            "| Status:", pool.status
        )

    print("\n--- POOL MEMBERS ---")
    members = db.query(PoolMember).all()

    for member in members:
        print(
            "Member ID:", member.member_id,
            "| Pool ID:", member.pool_id,
            "| User ID:", member.user_id
        )

finally:
    db.close()
