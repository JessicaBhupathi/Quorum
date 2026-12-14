import pytest
from sqlalchemy import text
from sqlalchemy.exc import DatabaseError

from tests.conftest import PRICES, login

API = "/api/v1"
OK = {"prices": PRICES, "stockConfirmed": True}
POOL_KEYS = {"id", "title", "category", "brand", "city", "standardPrice", "deposit", "memberCount", "minBuyers",
             "maxBuyers", "closesAt", "status"}


def test_pools_list_only_eligible_pools_with_public_fields(dealer_b) -> None:
    pools = dealer_b.get(f"{API}/dealer/pools").json()
    assert sorted(p["id"] for p in pools) == ["p-ac-blr", "p-bike-blr", "p-car-hyd", "p-fridge-hyd", "p-scooter-pune", "p-sofa-chn"]
    assert all(set(p) == POOL_KEYS for p in pools)
    ac = next(p for p in pools if p["id"] == "p-ac-blr")
    assert (ac["category"], ac["city"], ac["memberCount"], ac["maxBuyers"], ac["status"]) == ("Appliance", "Bengaluru", 14, 20, "open")


def test_pool_filters_and_lookup(dealer_b) -> None:
    assert [p["id"] for p in dealer_b.get(f"{API}/dealer/pools?city=Hyderabad").json()] == ["p-fridge-hyd", "p-car-hyd"]
    assert [p["id"] for p in dealer_b.get(f"{API}/dealer/pools?category=Car").json()] == ["p-car-hyd"]
    assert dealer_b.get(f"{API}/dealer/pools?category=Furniture&city=Pune").json() == []
    assert dealer_b.get(f"{API}/dealer/pools/p-wm-chn").json()["status"] == "closed"
    assert dealer_b.get(f"{API}/dealer/pools/nope").status_code == 404


def test_valid_bid_is_saved_with_dealer_pool_timestamp_and_status(dealer_b, app) -> None:
    response = dealer_b.post(f"{API}/dealer/pools/p-ac-blr/bids", json=OK)
    assert response.status_code == 201
    bid = response.json()
    assert (bid["poolId"], bid["dealerId"], bid["status"]) == ("p-ac-blr", "dealer-b", "sealed")
    assert [t["price"] for t in bid["tiers"]] == [58000, 55800, 53400, 51000]
    assert bid["submittedAt"].endswith("Z")
    from app.models import Bid

    with app.state.db.factory() as db:
        row = db.get(Bid, bid["id"])
        assert row and row.dealer_id == "dealer-b" and [t.price for t in row.tiers] == [58000, 55800, 53400, 51000]


def test_bid_survives_logout_and_login(dealer_b, new_client) -> None:
    bid_id = dealer_b.post(f"{API}/dealer/pools/p-ac-blr/bids", json=OK).json()["id"]
    dealer_b.post(f"{API}/auth/logout")
    again = login(new_client(), "dealer-b@demo.in")
    ids = [b["id"] for b in again.get(f"{API}/dealer/bids").json()]
    assert bid_id in ids and len(ids) == 4


@pytest.mark.parametrize(
    ("prices", "field"),
    [
        ({"5": 51000, "10": 55800, "15": 53400, "20": 50000}, "10"),   # price rises with more buyers
        ({"5": 65000, "10": 55800, "15": 53400, "20": 51000}, "5"),    # above the standard price
        ({"5": 60000, "10": 60000, "15": 60000, "20": 60000}, "20"),   # no real discount at 20 buyers
        ({"5": 58000, "10": 55800, "15": 53400, "20": 0}, "20"),
        ({"5": -1, "10": 55800, "15": 53400, "20": 51000}, "5"),
    ],
)
def test_server_rejects_invalid_pricing(dealer_b, prices, field) -> None:
    response = dealer_b.post(f"{API}/dealer/pools/p-ac-blr/bids", json={"prices": prices, "stockConfirmed": True})
    assert response.status_code == 422 and response.json()["code"] == "invalid_bid"
    assert field in response.json()["fields"]
    assert len(dealer_b.get(f"{API}/dealer/bids").json()) == 3  # nothing was saved


def test_server_rejects_malformed_bids(dealer_b) -> None:
    url = f"{API}/dealer/pools/p-ac-blr/bids"
    assert dealer_b.post(url, json={"prices": {"5": 1, "10": 1, "15": 1}, "stockConfirmed": True}).status_code == 422
    assert dealer_b.post(url, json={"prices": {**PRICES, "25": 1}, "stockConfirmed": True}).status_code == 422
    assert dealer_b.post(url, json={"prices": {**PRICES, "5": 58000.5}, "stockConfirmed": True}).status_code == 422
    assert dealer_b.post(url, json={"prices": PRICES, "stockConfirmed": False}).json()["fields"] == {
        "stockConfirmed": "Confirm that you have stock for the full pool."}
    assert dealer_b.post(url, json={"prices": PRICES, "stockConfirmed": True, "status": "won"}).status_code == 422


def test_duplicate_bid_for_same_pool_is_rejected(dealer_b, dealer_a) -> None:
    assert dealer_b.post(f"{API}/dealer/pools/p-ac-blr/bids", json=OK).status_code == 201
    again = dealer_b.post(f"{API}/dealer/pools/p-ac-blr/bids", json=OK)
    assert again.status_code == 409 and again.json()["code"] == "already_bid"
    assert dealer_b.post(f"{API}/dealer/pools/p-scooter-pune/bids", json=OK).status_code == 409  # seeded bid
    assert dealer_a.post(f"{API}/dealer/pools/p-fridge-hyd/bids", json={"prices": {"5": 37000, "10": 36000, "15": 35000, "20": 34000}, "stockConfirmed": True}).status_code == 201


def test_closed_and_unknown_pools_reject_bids(dealer_a) -> None:
    assert dealer_a.post(f"{API}/dealer/pools/p-wm-chn/bids", json=OK).json()["code"] == "pool_closed"
    assert dealer_a.post(f"{API}/dealer/pools/nope/bids", json=OK).status_code == 404


def test_submitted_bids_cannot_be_changed_or_withdrawn_via_the_api(dealer_b) -> None:
    bid_id = dealer_b.post(f"{API}/dealer/pools/p-ac-blr/bids", json=OK).json()["id"]
    for method in ("PUT", "PATCH", "DELETE"):
        response = dealer_b.request(method, f"{API}/dealer/bids/{bid_id}", json={"prices": PRICES})
        assert response.status_code == 409 and response.json()["code"] == "bid_immutable"
    saved = dealer_b.get(f"{API}/dealer/bids/{bid_id}").json()
    assert [t["price"] for t in saved["tiers"]] == [58000, 55800, 53400, 51000]


def test_the_database_itself_refuses_to_change_a_submitted_bid(app) -> None:
    with app.state.db.engine.begin() as conn:
        conn.execute(text("UPDATE bids SET status = 'lost' WHERE id = 'b-1'"))  # admin outcome: allowed
    for sql in (
        "UPDATE bid_tiers SET price = 1 WHERE bid_id = 'b-1'",
        "DELETE FROM bid_tiers WHERE bid_id = 'b-1'",
        "UPDATE bids SET pool_id = 'p-ac-blr' WHERE id = 'b-1'",
        "UPDATE bids SET dealer_id = 'dealer-a' WHERE id = 'b-1'",
        "UPDATE bids SET submitted_at = '2000-01-01' WHERE id = 'b-1'",
        "DELETE FROM bids WHERE id = 'b-1'",
    ):
        with pytest.raises(DatabaseError, match="immutable"), app.state.db.engine.begin() as conn:
            conn.execute(text(sql))
    with app.state.db.engine.connect() as conn:
        assert conn.execute(text("SELECT price FROM bid_tiers WHERE bid_id='b-1' AND min_buyers=20")).scalar() == 103000


def test_database_enforces_one_bid_per_dealer_per_pool(app) -> None:
    from sqlalchemy.exc import IntegrityError

    with pytest.raises(IntegrityError), app.state.db.engine.begin() as conn:
        conn.execute(text(
            "INSERT INTO bids (id, pool_id, dealer_id, stock_confirmed, status, submitted_at) "
            "VALUES ('dup', 'p-scooter-pune', 'dealer-b', 1, 'sealed', '2026-12-01')"))


def test_dealers_only_see_their_own_bids(dealer_a, dealer_b) -> None:
    mine_a = dealer_a.get(f"{API}/dealer/bids").json()
    mine_b = dealer_b.get(f"{API}/dealer/bids").json()
    assert [b["poolId"] for b in mine_a] == ["p-ac-blr"]
    assert [b["status"] for b in mine_b] == ["sealed", "won", "lost"]
    assert all(b["dealerId"] == "dealer-a" for b in mine_a)
    assert dealer_a.get(f"{API}/dealer/bids/b-2").status_code == 404
    for method in ("PUT", "PATCH", "DELETE"):
        assert dealer_a.request(method, f"{API}/dealer/bids/b-2", json={}).status_code == 404
    assert "dealer-b" not in dealer_a.get(f"{API}/dealer/bids").text
