"""Demo data identical to the frontend mock, so both implementations pass the same contract tests.

    python -m app.seed      # creates the database file and fills it
"""

import sys
from datetime import timedelta

from sqlalchemy.orm import Session

from . import clock
from .config import get_settings
from .db import Database, init_db
from .models import Bid, BidTier, Buyer, DealCode, Offer, Pool, Purchase, Setting, User
from .security import hash_code, hash_password

DEMO_PASSWORD = "DemoPass123!"
DAY, HOUR = timedelta(days=1), timedelta(hours=1)


def seed(db: Session, *, registration_enabled: bool = True) -> None:
    now = clock.now()
    rounds = 4 if get_settings().env == "test" else 12
    pw = hash_password(DEMO_PASSWORD, rounds)

    users = [("admin", "admin", "admin@demo.in", "BulkBuy Admin", "Admin", "9800000000", "Bengaluru", "", True)]
    users += [
        ("dealer-a", "dealer", "dealer-a@demo.in", "Sri Sai Electronics", "Ramesh Kumar", "9848011111", "Hyderabad", "36ABCDE1234F1Z5", True),
        ("dealer-b", "dealer", "dealer-b@demo.in", "Bengaluru Cool Home Appliances", "Anitha Rao", "9845022222", "Bengaluru", "29BCDEF2345G1Z6", True),
        ("dealer-c", "dealer", "dealer-c@demo.in", "Deccan Home Retail", "Imran Sheikh", "9700033333", "Chennai", "33CDEFG3456H1Z7", True),
    ]
    for uid, role, email, biz, owner, phone, city, gstin, verified in users:
        db.add(User(id=uid, role=role, email=email, password_hash=pw, business_name=biz, owner_name=owner,
                    phone=phone, city=city, gstin=gstin, verified=verified, created_at=now - 60 * DAY))
    db.add(Setting(key="dealer_registration_enabled", value="true" if registration_enabled else "false"))

    buyers = [("buyer-1", "Priya Sharma", "9876500001"), ("buyer-2", "Rahul Verma", "9876500002"),
              ("buyer-3", "Sneha Reddy", "9876500003"), ("buyer-4", "Arjun Nair", "9876500004"),
              ("buyer-5", "Meera Iyer", "9876500005")]
    for bid_, name, phone in buyers:
        db.add(Buyer(id=bid_, name=name, phone=phone, password_hash=pw))

    def pool(pid, title, cat, brand, city, std, dep, members, closes, status):  # type: ignore[no-untyped-def]
        db.add(Pool(id=pid, title=title, category=cat, brand=brand, city=city, standard_price=std, deposit=dep,
                    member_count=members, min_buyers=5, max_buyers=20, closes_at=now + closes, status=status))

    pool("p-ac-blr", "Split AC, 1.5 ton", "Appliance", None, "Bengaluru", 60000, 1000, 14, 4 * DAY, "open")
    pool("p-car-hyd", "Hyundai cars, any model", "Car", "Hyundai", "Hyderabad", 950000, 5000, 9, 9 * DAY, "open")
    pool("p-bike-blr", "Honda two-wheelers", "Two-wheeler", "Honda", "Bengaluru", 95000, 1000, 17, 3 * DAY, "open")
    pool("p-sofa-chn", "Sofa sets", "Furniture", None, "Chennai", 45000, 500, 6, 12 * DAY, "open")
    pool("p-fridge-hyd", "Double-door refrigerators", "Appliance", None, "Hyderabad", 38000, 500, 11, 6 * DAY, "open")
    pool("p-scooter-pune", "Electric scooters", "Two-wheeler", None, "Pune", 120000, 1000, 19, 30 * HOUR, "bidding")
    pool("p-wm-chn", "Washing machines", "Appliance", None, "Chennai", 32000, 500, 20, -3 * DAY, "closed")
    pool("p-tv-blr", "Smart TVs, 43 inch", "Appliance", None, "Bengaluru", 30000, 500, 20, -6 * DAY, "closed")
    pool("p-ac-old", "Air coolers", "Appliance", None, "Hyderabad", 18000, 500, 20, -10 * DAY, "closed")
    db.flush()

    bids = [
        ("b-1", "p-scooter-pune", "dealer-b", (116000, 112000, 107500, 103000), "sealed", 5 * HOUR),
        ("b-2", "p-wm-chn", "dealer-b", (31000, 29500, 28000, 26800), "won", 8 * DAY),
        ("b-3", "p-tv-blr", "dealer-b", (29500, 28200, 26900, 25400), "lost", 11 * DAY),
        ("b-4", "p-ac-blr", "dealer-a", (59000, 57000, 54500, 52600), "sealed", 20 * HOUR),
    ]
    for bid_id, pool_id, dealer, prices, status, ago in bids:
        bid = Bid(id=bid_id, pool_id=pool_id, dealer_id=dealer, stock_confirmed=True, status=status, submitted_at=now - ago)
        bid.tiers = [BidTier(min_buyers=m, price=p) for m, p in zip((5, 10, 15, 20), prices, strict=True)]
        db.add(bid)
    db.flush()

    # id, ref, pool, bid, dealer, buyer, title, price, deposit, valid_until, status, code
    offers = [
        ("o-act-1", "OF-1001", "p-wm-chn", "b-2", "dealer-b", "buyer-1", 26800, 500, 6 * DAY, "active", "BB-7K2Q-41"),
        ("o-act-2", "OF-1002", "p-wm-chn", "b-2", "dealer-b", "buyer-2", 26800, 500, 6 * DAY, "active", "BB-9M4R-52"),
        ("o-act-3", "OF-1003", "p-wm-chn", "b-2", "dealer-b", "buyer-3", 26800, 500, 6 * DAY, "active", "BB-3C8W-63"),
        ("o-exp", "OF-1004", "p-wm-chn", "b-2", "dealer-b", "buyer-4", 26800, 500, -1 * DAY, "active", "BB-EXPD-10"),
        ("o-used", "OF-1005", "p-wm-chn", "b-2", "dealer-b", "buyer-5", 26800, 500, 3 * DAY, "used", "BB-USED-77"),
        ("o-other", "OF-2001", "p-ac-old", None, "dealer-a", "buyer-1", 14500, 500, 6 * DAY, "active", "BB-OTHR-31"),
    ]
    for oid, ref, pid, bid_id, dealer, buyer, price, dep, valid, status, code in offers:
        title = db.get(Pool, pid).title  # type: ignore[union-attr]
        db.add(Offer(id=oid, reference=ref, pool_id=pid, bid_id=bid_id, dealer_id=dealer, buyer_id=buyer,
                     product_title=title, approved_price=price, deposit=dep, valid_until=now + valid,
                     status=status, created_at=now - 2 * DAY))
        db.flush()
        db.add(DealCode(offer_id=oid, code_hash=hash_code(code), used_at=(now - DAY) if status == "used" else None))
    db.add(Purchase(reference="PC-SEED-0001", offer_id="o-used", dealer_id="dealer-b", transaction_ref="TXN-SEED-0001",
                    invoice_number="INV-0001", amount=26800, purchase_date=(now - DAY).date().isoformat(),
                    product_detail="Front-load washing machine 7 kg", notes="", confirmed_at=now - DAY))
    db.commit()


def main() -> int:
    db = Database()
    init_db(db.engine)
    with db.factory() as session:
        seed(session)
    print("Seeded demo data. Demo password for all users:", DEMO_PASSWORD)
    print("Demo deal codes (dealer-b): BB-7K2Q-41 (active), BB-EXPD-10 (expired), BB-USED-77 (already used)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
