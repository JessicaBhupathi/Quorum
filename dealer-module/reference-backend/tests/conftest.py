import os

os.environ["BULKBUY_ENV"] = "test"
os.environ["BULKBUY_CODE_PEPPER"] = "test-pepper-test-pepper-test-pepper-123"

from collections.abc import Callable  # noqa: E402

import pytest  # noqa: E402
from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import create_app  # noqa: E402
from app.seed import DEMO_PASSWORD, seed  # noqa: E402

HEADERS = {"X-Requested-With": "bulkbuy"}
PRICES = {"5": 58000, "10": 55800, "15": 53400, "20": 51000}
NEW_DEALER = {
    "businessName": "Fresh Motors", "ownerName": "Neha Rao", "phone": "+91 98450 99999", "email": "Neha@Fresh.in",
    "city": "Pune", "gstin": "27AAAAA0000A1Z5", "password": "Strong123",
}
PURCHASE = {
    "transactionRef": "TXN-2026-0001", "invoiceNumber": "INV-7788", "amount": 26800,
    "purchaseDate": None, "productDetail": "Front-load washing machine 7 kg, serial WM123", "notes": "",
}


@pytest.fixture()
def app() -> FastAPI:
    application = create_app("sqlite://")
    with application.state.db.factory() as db:
        seed(db)
    return application


@pytest.fixture()
def new_client(app: FastAPI) -> Callable[[], TestClient]:
    return lambda: TestClient(app, headers=HEADERS)


def login(client: TestClient, email: str, password: str = DEMO_PASSWORD) -> TestClient:
    response = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return client


@pytest.fixture()
def anon(new_client: Callable[[], TestClient]) -> TestClient:
    return new_client()


@pytest.fixture()
def dealer_b(new_client: Callable[[], TestClient]) -> TestClient:
    return login(new_client(), "dealer-b@demo.in")


@pytest.fixture()
def dealer_a(new_client: Callable[[], TestClient]) -> TestClient:
    return login(new_client(), "dealer-a@demo.in")


@pytest.fixture()
def admin(new_client: Callable[[], TestClient]) -> TestClient:
    return login(new_client(), "admin@demo.in")


def today() -> str:
    from app import clock

    return clock.now().date().isoformat()
