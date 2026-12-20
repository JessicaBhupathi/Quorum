import pytest
from sqlalchemy import select

from app import clock
from app.models import SessionRow, User
from tests.conftest import HEADERS, NEW_DEALER, login

API = "/api/v1"


def test_public_settings_report_registration_switch(anon, admin) -> None:
    assert anon.get(f"{API}/public/settings").json() == {"registrationEnabled": True}
    assert admin.patch(f"{API}/admin/settings", json={"dealerRegistrationEnabled": False}).status_code == 200
    assert anon.get(f"{API}/public/settings").json() == {"registrationEnabled": False}


def test_registration_is_blocked_until_admin_enables_it(anon, admin) -> None:
    admin.patch(f"{API}/admin/settings", json={"dealerRegistrationEnabled": False})
    blocked = anon.post(f"{API}/auth/register-dealer", json=NEW_DEALER)
    assert blocked.status_code == 403 and blocked.json()["code"] == "registration_disabled"
    admin.patch(f"{API}/admin/settings", json={"dealerRegistrationEnabled": True})
    assert anon.post(f"{API}/auth/register-dealer", json=NEW_DEALER).status_code == 201


def test_registration_creates_unverified_dealer_with_hashed_password(anon, app) -> None:
    response = anon.post(f"{API}/auth/register-dealer", json=NEW_DEALER)
    body = response.json()
    assert body["verified"] is False and body["email"] == "neha@fresh.in" and body["phone"] == "9845099999"
    assert "password" not in str(body).lower() and "hash" not in str(body).lower()
    with app.state.db.factory() as db:
        user = db.scalar(select(User).where(User.email == "neha@fresh.in"))
        assert user and user.role == "dealer" and user.verified is False
        assert user.password_hash.startswith("$2") and "Strong123" not in user.password_hash
    assert anon.get(f"{API}/auth/me").json()["email"] == "neha@fresh.in"  # registration signs the dealer in


def test_registration_validates_every_field(anon) -> None:
    bad = {**NEW_DEALER, "businessName": "", "ownerName": "x", "phone": "123", "email": "nope", "city": "Atlantis",
           "gstin": "XYZ", "password": "short"}
    response = anon.post(f"{API}/auth/register-dealer", json=bad)
    assert response.status_code == 422
    assert set(response.json()["fields"]) == {"businessName", "ownerName", "phone", "email", "city", "gstin", "password"}
    assert anon.post(f"{API}/auth/register-dealer", json={"email": "a@b.in"}).status_code == 422
    extra = anon.post(f"{API}/auth/register-dealer", json={**NEW_DEALER, "verified": True, "role": "admin"})
    assert extra.status_code == 422  # mass-assignment of verified/role is rejected


def test_duplicate_email_is_rejected_case_insensitively(anon) -> None:
    assert anon.post(f"{API}/auth/register-dealer", json=NEW_DEALER).status_code == 201
    again = anon.post(f"{API}/auth/register-dealer", json={**NEW_DEALER, "email": "NEHA@fresh.in"})
    assert again.status_code == 409 and again.json()["code"] == "email_taken"
    assert anon.post(f"{API}/auth/register-dealer", json={**NEW_DEALER, "email": "dealer-a@demo.in"}).status_code == 409


def test_login_sets_httponly_cookie_and_me_works(anon) -> None:
    response = anon.post(f"{API}/auth/login", json={"email": "DEALER-B@demo.in", "password": "DemoPass123!"})
    assert response.status_code == 200 and response.json()["role"] == "dealer"
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie and "bb_session=" in cookie
    assert anon.get(f"{API}/auth/me").json()["id"] == "dealer-b"


def test_wrong_password_and_unknown_email_are_indistinguishable(anon) -> None:
    wrong = anon.post(f"{API}/auth/login", json={"email": "dealer-b@demo.in", "password": "WrongPass123!"})
    unknown = anon.post(f"{API}/auth/login", json={"email": "ghost@demo.in", "password": "WrongPass123!"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json() == {"code": "invalid_credentials", "message": "Email or password is incorrect."}


def test_session_token_is_stored_only_as_a_hash(anon, app) -> None:
    login(anon, "dealer-b@demo.in")
    token = anon.cookies.get("bb_session")
    with app.state.db.factory() as db:
        stored = [r.token_hash for r in db.scalars(select(SessionRow))]
    assert token and token not in stored and len(stored) == 1


def test_logout_invalidates_the_session(dealer_b) -> None:
    assert dealer_b.get(f"{API}/dealer/bids").status_code == 200
    token = dealer_b.cookies.get("bb_session")
    assert dealer_b.post(f"{API}/auth/logout").status_code == 204
    assert dealer_b.get(f"{API}/auth/me").status_code == 401
    dealer_b.cookies.set("bb_session", token)  # replaying the old token must fail
    assert dealer_b.get(f"{API}/dealer/bids").status_code == 401


def test_sessions_expire(dealer_b, monkeypatch) -> None:
    later = clock.now().replace(microsecond=0) + __import__("datetime").timedelta(hours=9)
    monkeypatch.setattr(clock, "now", lambda: later)
    assert dealer_b.get(f"{API}/auth/me").status_code == 401


def test_state_changing_requests_need_the_csrf_header(app) -> None:
    from fastapi.testclient import TestClient

    bare = TestClient(app)  # no X-Requested-With
    response = bare.post(f"{API}/auth/login", json={"email": "dealer-b@demo.in", "password": "DemoPass123!"})
    assert response.status_code == 403 and response.json()["code"] == "csrf"
    assert bare.get(f"{API}/public/settings").status_code == 200  # reads are unaffected


DEALER_ROUTES = [
    ("GET", "/dealer/pools"), ("GET", "/dealer/pools/p-ac-blr"), ("POST", "/dealer/pools/p-ac-blr/bids"),
    ("GET", "/dealer/bids"), ("GET", "/dealer/bids/b-1"), ("PUT", "/dealer/bids/b-1"),
    ("PATCH", "/dealer/bids/b-1"), ("DELETE", "/dealer/bids/b-1"), ("POST", "/dealer/verify-code"),
    ("GET", "/dealer/offers/o-act-1"), ("POST", "/dealer/offers/o-act-1/purchase"), ("GET", "/auth/me"),
]


@pytest.mark.parametrize(("method", "path"), DEALER_ROUTES)
def test_every_dealer_route_requires_sign_in(anon, method, path) -> None:
    assert anon.request(method, API + path, json={}).status_code == 401


@pytest.mark.parametrize(("method", "path"), [r for r in DEALER_ROUTES if r[1] != "/auth/me"])
def test_admins_cannot_use_dealer_routes(admin, method, path) -> None:
    assert admin.request(method, API + path, json={}).status_code == 403


def test_only_admins_reach_admin_routes(anon, dealer_b) -> None:
    for client, expected in ((anon, 401), (dealer_b, 403)):
        assert client.patch(f"{API}/admin/settings", json={"dealerRegistrationEnabled": False}).status_code == expected
        assert client.post(f"{API}/admin/dealers/dealer-a/verify").status_code == expected


def test_admin_approval_unlocks_bidding(anon, admin) -> None:
    anon.post(f"{API}/auth/register-dealer", json=NEW_DEALER)
    dealer_id = anon.get(f"{API}/auth/me").json()["id"]
    from tests.conftest import PRICES

    body = {"prices": PRICES, "stockConfirmed": True}
    locked = anon.post(f"{API}/dealer/pools/p-ac-blr/bids", json=body)
    assert locked.status_code == 403 and locked.json()["code"] == "not_verified"
    assert anon.get(f"{API}/dealer/pools").status_code == 200  # browsing is allowed
    assert admin.post(f"{API}/admin/dealers/{dealer_id}/verify").json()["verified"] is True
    assert anon.post(f"{API}/dealer/pools/p-ac-blr/bids", json=body).status_code == 201
    assert admin.post(f"{API}/admin/dealers/nope/verify").status_code == 404
    assert HEADERS
