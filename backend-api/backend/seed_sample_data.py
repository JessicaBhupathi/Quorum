
from datetime import datetime, timedelta, timezone
from pathlib import Path
import random
import secrets

from backend.app.database import SessionLocal
from backend.app import models
from backend.app.services.auth_service import hash_password


# ---------------- CONFIGURATION ----------------

rng = random.Random(20261218)

SEED_LOCATION = "Quorum Demo Seed: Kakinada, Andhra Pradesh"

BUYER_NAMES = [
    "Aditya Rao", "Sneha Kumar", "Rahul Varma", "Ananya Reddy",
    "Kiran Das", "Meera Shah", "Vikram Naidu", "Divya Patel",
    "Arjun Singh", "Pooja Nair", "Sanjay Kumar", "Kavya Rao",
    "Rohan Das", "Ishita Verma", "Nikhil Reddy", "Sravya Naidu"
]

DEALER_NAMES = [
    ("Sri Lakshmi Motors", "Lakshmi Motors"),
    ("Vijaya Electronics", "Vijaya Electronics"),
    ("Andhra Home Supplies", "Andhra Home Supplies")
]

CATEGORIES = [
    "Car",
    "Bike",
    "Television",
    "Refrigerator",
    "Washing Machine"
]

credentials = []
created_buyers = 0
created_dealers = 0


# ---------------- DATABASE ----------------

db = SessionLocal()

try:
    # Prevent duplicate sample pools.
    existing_seed_pools = db.query(models.Pool).filter(
        models.Pool.location.like("Quorum Demo Seed:%")
    ).count()

    if existing_seed_pools:
        raise RuntimeError(
            "Sample pools already exist. Seed cancelled to prevent duplicates."
        )

    # ---------------- BUYERS ----------------

    buyers = []

    for index, name in enumerate(BUYER_NAMES, start=1):
        email = f"demo.buyer{index:02d}@quorum.test"

        buyer = db.query(models.User).filter(
            models.User.email == email
        ).first()

        if buyer:
            if buyer.role != "buyer":
                raise RuntimeError(f"Incorrect role for {email}")
        else:
            password = secrets.token_urlsafe(12)

            buyer = models.User(
                name=name,
                email=email,
                password_hash=hash_password(password),
                role="buyer",
                status="verified"
            )

            db.add(buyer)
            created_buyers += 1

            credentials.append(
                f"BUYER | {email} | {password}"
            )

        buyers.append(buyer)

    db.flush()

    # ---------------- DEALERS ----------------

    dealers = []

    for index, (name, business) in enumerate(
        DEALER_NAMES, start=1
    ):
        email = f"demo.dealer{index:02d}@quorum.test"

        dealer = db.query(models.User).filter(
            models.User.email == email
        ).first()

        if dealer:
            if dealer.role != "dealer":
                raise RuntimeError(f"Incorrect role for {email}")
        else:
            password = secrets.token_urlsafe(12)

            dealer = models.User(
                name=name,
                email=email,
                password_hash=hash_password(password),
                role="dealer",
                business_name=business,
                status="verified"
            )

            db.add(dealer)
            created_dealers += 1

            credentials.append(
                f"DEALER | {email} | {password}"
            )

        dealers.append(dealer)

    db.flush()

    # Include existing verified dealers as bid participants.
    all_dealers = db.query(models.User).filter(
        models.User.role == "dealer",
        models.User.status == "verified"
    ).order_by(models.User.user_id).all()

    if len(all_dealers) < 2:
        raise RuntimeError("At least two verified dealers are required.")

    # ---------------- PRODUCTS ----------------

    selected_products = []

    for category in CATEGORIES:
        category_products = db.query(models.Product).filter(
            models.Product.category == category,
            models.Product.dealer_id.is_(None)
        ).all()

        if len(category_products) < 2:
            raise RuntimeError(
                f"Not enough catalogue products in {category}"
            )

        selected_products.extend(
            rng.sample(category_products, 2)
        )

    rng.shuffle(selected_products)

    # ---------------- POOLS AND MEMBERSHIPS ----------------

    now = datetime.now(timezone.utc)
    created_pools = []
    created_memberships = 0

    for index, product in enumerate(selected_products):

        creator = buyers[index % len(buyers)]

        target_qty = 5

        # Four pools will have approved offers.
        has_approved_bid = index < 4

        # Pending pools have a mixture of open and full status.
        if has_approved_bid:
            member_count = 4
            pool_status = "published"
        elif index % 2 == 0:
            member_count = 5
            pool_status = "full"
        else:
            member_count = 3
            pool_status = "open"

        pool = models.Pool(
            product_id=product.product_id,
            product_name=product.product_name,
            category=product.category,
            location=SEED_LOCATION,
            created_by=creator.user_id,
            target_qty=target_qty,
            joined_qty=member_count,
            base_price=product.original_price,
            deadline=now + timedelta(days=7 + index),
            status=pool_status
        )

        db.add(pool)
        db.flush()

        created_pools.append(pool)

        # Creator is automatically a member.
        member_ids = [creator.user_id]

        other_buyers = [
            buyer for buyer in buyers
            if buyer.user_id != creator.user_id
        ]

        selected_members = rng.sample(
            other_buyers,
            member_count - 1
        )

        member_ids.extend(
            buyer.user_id for buyer in selected_members
        )

        for buyer_id in member_ids:
            db.add(
                models.PoolMember(
                    pool_id=pool.pool_id,
                    user_id=buyer_id
                )
            )
            created_memberships += 1

    db.flush()

    # ---------------- DEALER BIDS ----------------

    created_bids = 0
    approved_count = 0
    rejected_count = 0
    pending_count = 0

    for index, pool in enumerate(created_pools):

        base_price = pool.base_price

        # Two different dealer prices per pool.
        prices = [
            round(base_price * 0.96, 2),
            round(base_price * 0.92, 2)
        ]

        for bid_index in range(2):

            dealer = all_dealers[
                (index * 2 + bid_index) % len(all_dealers)
            ]

            # One approved bid in each of the first four pools.
            if index < 4:
                if bid_index == 0:
                    bid_status = "rejected"
                    approved_price = None
                    rejected_count += 1
                else:
                    bid_status = "approved"
                    approved_price = prices[bid_index]
                    approved_count += 1
            else:
                bid_status = "pending"
                approved_price = None
                pending_count += 1

            bid = models.Bid(
                pool_id=pool.pool_id,
                dealer_id=dealer.user_id,
                dealer_name=dealer.business_name or dealer.name,
                offered_price=prices[bid_index],
                approved_final_price=approved_price,
                min_qty=2,
                delivery_days=3 + bid_index * 2,
                notes="Quorum demonstration sample bid",
                status=bid_status
            )

            db.add(bid)
            created_bids += 1

    # ---------------- COMMIT ----------------

    db.commit()

    print("\nSAMPLE DATA INSERTION SUCCESSFUL")
    print("--------------------------------")
    print("New buyers:", created_buyers)
    print("New dealers:", created_dealers)
    print("Pools created:", len(created_pools))
    print("Memberships created:", created_memberships)
    print("Bids created:", created_bids)
    print("Approved bids:", approved_count)
    print("Rejected bids:", rejected_count)
    print("Pending bids:", pending_count)

    # Save generated login details locally.
    if credentials:
        credential_file = (
            Path(__file__).parent /
            "sample_account_credentials.local.txt"
        )

        credential_file.write_text(
            "\n".join(credentials),
            encoding="utf-8"
        )

        print(
            "\nNew account login details saved locally to:"
        )
        print(credential_file.name)
        print("Do not share or commit this file.")

except Exception as error:
    db.rollback()
    print("\nSEED FAILED:", error)
    raise

finally:
    db.close()
