import csv
from pathlib import Path

from backend.app.database import SessionLocal
from backend.app.models import Product

CSV_PATH = Path("data/tco/standardized_products.csv")

db = SessionLocal()

try:
    if not CSV_PATH.exists():
        raise FileNotFoundError(f"CSV not found: {CSV_PATH}")

    existing_products = db.query(Product).all()

    existing_keys = {
        (p.product_name.strip().casefold(), (p.category or "").strip().casefold())
        for p in existing_products
    }

    inserted = 0
    skipped = 0
    new_products = []

    with CSV_PATH.open("r", encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)

        required = {"product_name", "category", "original_price"}
        if not required.issubset(reader.fieldnames or []):
            raise ValueError("CSV is missing required columns.")

        for row in reader:
            name = row["product_name"].strip()
            category = row["category"].strip()
            price = float(row["original_price"])

            if not name or not category or price <= 0:
                skipped += 1
                continue

            if len(name) > 150:
                raise ValueError(f"Product name exceeds 150 characters: {name}")

            key = (name.casefold(), category.casefold())

            if key in existing_keys:
                skipped += 1
                continue

            new_products.append(
                Product(
                    product_name=name,
                    description="TCO India catalogue product",
                    category=category,
                    original_price=price,
                    stock=0,
                    dealer_id=None
                )
            )

            existing_keys.add(key)
            inserted += 1

    db.add_all(new_products)
    db.commit()

    print("\nPRODUCT IMPORT SUCCESSFUL")
    print("New products inserted:", inserted)
    print("Rows skipped:", skipped)
    print("Total products in database:", db.query(Product).count())

    print("\nCATEGORY TOTALS:")
    from sqlalchemy import func
    results = (
        db.query(Product.category, func.count(Product.product_id))
        .group_by(Product.category)
        .all()
    )

    for category, count in results:
        print(f"{category}: {count}")

except Exception as error:
    db.rollback()
    print("IMPORT FAILED:", error)
    raise

finally:
    db.close()
