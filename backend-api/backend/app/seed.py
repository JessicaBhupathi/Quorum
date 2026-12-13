
from backend.app.database import SessionLocal
from backend.app.models import User, Product

db = SessionLocal()

try:
    # Create sample users
    dealer = User(
        name="Ravi Traders",
        email="dealer@example.com",
        password_hash="demo_hash_not_for_login",
        role="dealer",
        business_name="Ravi Traders",
        gst_number="GST-DEMO-001",
        status="verified"
    )

    buyer1 = User(
        name="Arun",
        email="arun@example.com",
        password_hash="demo_hash_not_for_login",
        role="buyer",
        status="verified"
    )

    buyer2 = User(
        name="Priya",
        email="priya@example.com",
        password_hash="demo_hash_not_for_login",
        role="buyer",
        status="verified"
    )

    db.add_all([dealer, buyer1, buyer2])
    db.commit()

    # Create sample products
    product1 = Product(
        product_name="Wireless Mouse",
        description="Wireless optical mouse",
        category="Electronics",
        original_price=500,
        stock=100,
        dealer_id=dealer.user_id
    )

    product2 = Product(
        product_name="Notebook",
        description="A4 ruled notebook",
        category="Stationery",
        original_price=80,
        stock=200,
        dealer_id=dealer.user_id
    )

    db.add_all([product1, product2])
    db.commit()

    print("Sample users and products inserted successfully!")

except Exception as e:
    db.rollback()
    print("Error:", e)

finally:
    db.close()
