
from datetime import datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.database import Base, get_db
from backend.app import models, dealer_models
from backend.app.dealer_auth import current_dealer
from backend.app.dealer_routes import router as dealer_router


@pytest.fixture
def test_environment():
    # Create an isolated in-memory SQLite database.
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    TestingSession = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=engine,
        expire_on_commit=False,
    )

    Base.metadata.create_all(bind=engine)

    setup_db = TestingSession()

    try:
        owner = models.User(
            name="Pool Owner",
            email="owner@test.com",
            password_hash="test",
            role="dealer",
        )

        bidder = models.User(
            name="Bidder",
            email="bidder@test.com",
            password_hash="test",
            role="dealer",
        )

        setup_db.add_all([owner, bidder])
        setup_db.commit()

        owner_profile = dealer_models.DealerProfile(
            user_id=owner.user_id,
            business_name="Owner Business",
            owner_name="Owner",
            phone="9876543210",
            city="Rajahmundry",
            gstin="37ABCDE1234F1Z5",
            verified=True,
        )

        bidder_profile = dealer_models.DealerProfile(
            user_id=bidder.user_id,
            business_name="Bidder Business",
            owner_name="Bidder",
            phone="9876543211",
            city="Rajahmundry",
            gstin="37FGHIJ5678K1Z2",
            verified=True,
        )

        product = models.Product(
            product_name="Test Laptop",
            description="Test product",
            category="Electronics",
            original_price=50000,
            stock=100,
            dealer_id=owner.user_id,
        )

        setup_db.add_all([owner_profile, bidder_profile, product])
        setup_db.commit()

        pool = models.Pool(
            product_id=product.product_id,
            created_by=owner.user_id,
            target_buyers=20,
            current_buyers=5,
            status="open",
            city="Rajahmundry",
            deposit=100,
            min_buyers=5,
            closes_at=datetime.utcnow() + timedelta(days=2),
        )

        setup_db.add(pool)
        setup_db.commit()

        app = FastAPI()
        app.include_router(dealer_router)

        def override_get_db():
            db = TestingSession()
            try:
                yield db
            finally:
                db.close()

        def override_current_dealer():
            return bidder, bidder_profile

        app.dependency_overrides[get_db] = override_get_db
        app.dependency_overrides[current_dealer] = override_current_dealer

        client = TestClient(app)

        yield client, TestingSession, app, owner, owner_profile, pool

        client.close()

    finally:
        setup_db.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def valid_bid():
    return {
        "prices": {
            "5": 48000,
            "10": 46000,
            "15": 44000,
            "20": 42000,
        },
        "stock_confirmed": True,
    }


def submit(client, pool_id, payload=None):
    return client.post(
        f"/api/v1/dealer/pools/{pool_id}/bids",
        json=payload or valid_bid(),
        headers={"X-Requested-With": "bulkbuy"},
    )


def test_dealer_cannot_bid_on_own_pool(test_environment):
    client, TestingSession, app, owner, owner_profile, pool = test_environment

    app.dependency_overrides[current_dealer] = (
        lambda: (owner, owner_profile)
    )

    response = submit(client, pool.pool_id)

    assert response.status_code == 403

    db = TestingSession()
    try:
        assert db.query(dealer_models.DealerBid).count() == 0
    finally:
        db.close()


def test_valid_bid_is_saved_with_four_tiers(test_environment):
    client, TestingSession, app, owner, owner_profile, pool = test_environment

    response = submit(client, pool.pool_id)

    assert response.status_code in (200, 201)

    db = TestingSession()
    try:
        assert db.query(dealer_models.DealerBid).count() == 1
        assert db.query(dealer_models.DealerBidTier).count() == 4
    finally:
        db.close()


def test_invalid_bid_prices_are_rejected(test_environment):
    client, TestingSession, app, owner, owner_profile, pool = test_environment

    payload = valid_bid()
    payload["prices"]["10"] = 49000

    response = submit(client, pool.pool_id, payload)

    assert response.status_code == 422

    db = TestingSession()
    try:
        assert db.query(dealer_models.DealerBid).count() == 0
    finally:
        db.close()


def test_duplicate_bid_is_rejected(test_environment):
    client, TestingSession, app, owner, owner_profile, pool = test_environment

    first = submit(client, pool.pool_id)
    second = submit(client, pool.pool_id)

    assert first.status_code in (200, 201)
    assert second.status_code == 409

    db = TestingSession()
    try:
        assert db.query(dealer_models.DealerBid).count() == 1
    finally:
        db.close()
