import json
from datetime import timedelta

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DatabaseError, IntegrityError

from app import clock
from app.models import DealCode, Offer, Purchase
from tests.conftest import PURCHASE, login, today

API = "/api/v1"
OFFER_KEYS = {"offerId", "reference", "product", "poolId", "poolRef", "approvedPrice", "deposit", "balanceDue",
              "validUntil", "status", "buyerName", "purchase"}


def verify(client, code):
    return client.post(f"{API}/dealer/verify-code", json={"code": code})


def buy(client, offer_id="o-act-1", **over):
    body = {**PURCHASE, "purchaseDate": today(), **over}
    return client.post(f"{API}/dealer/offers/{offer_id}/purchase", json=body)


# ------------------------------------------------------------------ verification
def test_valid_code_returns_the_approved_offer_without_private_buyer_data(dealer_b) -> None:
    response = verify(dealer_b, "BB-7K2Q-41")
    assert response.status_code == 200
    offer = response.json()
    assert set(offer) == OFFER_KEYS
    assert (offer["status"], offer["approvedPrice"], offer["deposit"], offer["balanceDue"]) == ("active", 26800, 500, 26300)
    assert offer["product"] == "Washing machines" and offer["poolId"] == "p-wm-chn" and offer["purchase"] is None
    assert offer["buyerName"] == "Priya S."
    for secret in ("9876500001", "Priya Sharma", "$2b$", "hash", "password"):
        assert secret not in response.text


def test_codes_are_normalised(dealer_b) -> None:
    assert verify(dealer_b, "  bb-7k2q-41 ").json()["offerId"] == "o-act-1"


def test_expired_and_used_codes_are_reported_not_hidden(dealer_b) -> None:
    expired = verify(dealer_b, "BB-EXPD-10").json()
    assert expired["status"] == "expired" and expired["purchase"] is None
    used = verify(dealer_b, "BB-USED-77").json()
    assert used["status"] == "used" and used["purchase"]["reference"] == "PC-SEED-0001"


@pytest.mark.parametrize("code", ["", "nonsense", "BB-ZZZZ-99", "BB-7K2Q-4", "BB-7K2Q-41; DROP TABLE users", "bb-7k2q-ab"])
def test_invalid_codes_are_rejected(dealer_b, code) -> None:
    response = verify(dealer_b, code)
    assert response.status_code == 404 and response.json()["code"] == "invalid_code"


def test_another_dealers_code_looks_exactly_like_a_missing_code(dealer_b, dealer_a) -> None:
    other = verify(dealer_b, "BB-OTHR-31")  # belongs to dealer-a
    missing = verify(dealer_b, "BB-NONE-00")
    assert other.status_code == missing.status_code == 404
    assert other.json() == missing.json()
    assert verify(dealer_a, "BB-OTHR-31").json()["offerId"] == "o-other"
    assert verify(dealer_a, "BB-7K2Q-41").status_code == 404


def test_unverified_dealers_cannot_verify(anon, admin) -> None:
    from tests.conftest import NEW_DEALER

    anon.post(f"{API}/auth/register-dealer", json=NEW_DEALER)
    assert verify(anon, "BB-7K2Q-41").json()["code"] == "not_verified"


def test_repeated_wrong_guesses_are_throttled_even_for_a_valid_code(dealer_b, monkeypatch) -> None:
    for i in range(10):
        assert verify(dealer_b, f"BB-WRN{i}-00").status_code == 404
    blocked = verify(dealer_b, "BB-7K2Q-41")
    assert blocked.status_code == 429 and blocked.json()["code"] == "too_many_attempts"
    later = clock.now() + timedelta(minutes=16)
    monkeypatch.setattr(clock, "now", lambda: later)
    assert verify(dealer_b, "BB-7K2Q-41").status_code == 200


def test_successful_checks_do_not_count_toward_the_throttle(dealer_b) -> None:
    for _ in range(15):
        assert verify(dealer_b, "BB-7K2Q-41").status_code == 200


def test_throttle_is_per_dealer(dealer_a, dealer_b) -> None:
    for i in range(10):
        verify(dealer_b, f"BB-WRN{i}-00")
    assert verify(dealer_b, "BB-7K2Q-41").status_code == 429
    assert verify(dealer_a, "BB-OTHR-31").status_code == 200


def test_deal_codes_are_never_stored_in_plain_text(app) -> None:
    with app.state.db.factory() as db:
        hashes = [r.code_hash for r in db.scalars(select(DealCode))]
        dump = json.dumps([[str(v) for v in row] for row in db.execute(text("SELECT * FROM deal_codes")).all()])
    assert len(hashes) == 6 and all(len(h) == 64 for h in hashes)
    for code in ("BB-7K2Q-41", "BB-USED-77", "BB-OTHR-31"):
        assert code not in dump and code not in hashes


def test_get_offer_is_limited_to_the_owner(dealer_a, dealer_b, anon) -> None:
    assert dealer_b.get(f"{API}/dealer/offers/o-act-1").json()["status"] == "active"
    assert dealer_a.get(f"{API}/dealer/offers/o-act-1").status_code == 404
    assert dealer_b.get(f"{API}/dealer/offers/o-other").status_code == 404
    assert dealer_b.get(f"{API}/dealer/offers/nope").status_code == 404
    assert anon.get(f"{API}/dealer/offers/o-act-1").status_code == 401


# ----------------------------------------------------------------------- purchase
def test_successful_purchase_is_saved_and_closes_the_offer(dealer_b, app) -> None:
    response = buy(dealer_b)
    assert response.status_code == 201
    result = response.json()
    assert result["reference"].startswith("PC-") and len(result["reference"]) == 18
    assert result["transactionRef"] == "TXN-2026-0001" and result["amount"] == 26800
    with app.state.db.factory() as db:
        purchase = db.scalar(select(Purchase).where(Purchase.reference == result["reference"]))
        assert purchase and purchase.dealer_id == "dealer-b" and purchase.offer_id == "o-act-1"
        assert db.get(Offer, "o-act-1").status == "used"
        assert db.scalar(select(DealCode).where(DealCode.offer_id == "o-act-1")).used_at is not None
    again = verify(dealer_b, "BB-7K2Q-41").json()
    assert again["status"] == "used" and again["purchase"]["reference"] == result["reference"]


def test_purchase_references_are_unique(dealer_b) -> None:
    refs = {buy(dealer_b, oid, transactionRef=f"TXN-UNIQ-{oid}").json()["reference"] for oid in ("o-act-1", "o-act-2", "o-act-3")}
    assert len(refs) == 3


def test_a_purchase_cannot_be_confirmed_twice(dealer_b, app) -> None:
    assert buy(dealer_b).status_code == 201
    second = buy(dealer_b, transactionRef="TXN-OTHER-9999")
    assert second.status_code == 409 and second.json()["code"] == "already_confirmed"
    assert buy(dealer_b, "o-used").json()["code"] == "already_confirmed"
    with app.state.db.factory() as db:
        assert len(db.scalars(select(Purchase).where(Purchase.offer_id == "o-act-1")).all()) == 1


def test_expired_offers_cannot_be_processed(dealer_b) -> None:
    response = buy(dealer_b, "o-exp")
    assert response.status_code == 409 and response.json()["code"] == "offer_expired"


def test_offers_that_expire_while_open_are_refused(dealer_b, app) -> None:
    with app.state.db.engine.begin() as conn:
        conn.execute(text("UPDATE offers SET valid_until = :t WHERE id = 'o-act-1'"),
                     {"t": clock.now() - timedelta(minutes=1)})
    assert dealer_b.get(f"{API}/dealer/offers/o-act-1").json()["status"] == "expired"
    assert buy(dealer_b).json()["code"] == "offer_expired"


def test_amount_must_equal_the_approved_price(dealer_b) -> None:
    response = buy(dealer_b, amount=25000)
    assert response.status_code == 422 and response.json()["code"] == "amount_mismatch"
    assert dealer_b.get(f"{API}/dealer/offers/o-act-1").json()["status"] == "active"


@pytest.mark.parametrize(
    ("over", "field"),
    [
        ({"transactionRef": "ab"}, "transactionRef"),
        ({"transactionRef": "bad ref!"}, "transactionRef"),
        ({"invoiceNumber": ""}, "invoiceNumber"),
        ({"productDetail": "x"}, "productDetail"),
        ({"purchaseDate": "12/12/2026"}, "purchaseDate"),
        ({"purchaseDate": "2999-01-01"}, "purchaseDate"),
        ({"purchaseDate": "2000-01-01"}, "purchaseDate"),
        ({"notes": "n" * 301}, "notes"),
    ],
)
def test_invalid_transaction_details_are_rejected(dealer_b, over, field) -> None:
    response = buy(dealer_b, **over)
    assert response.status_code == 422 and field in response.json()["fields"]
    assert dealer_b.get(f"{API}/dealer/offers/o-act-1").json()["purchase"] is None


def test_missing_or_extra_fields_are_rejected(dealer_b) -> None:
    url = f"{API}/dealer/offers/o-act-1/purchase"
    assert dealer_b.post(url, json={"transactionRef": "TXN-123456"}).status_code == 422
    assert buy(dealer_b, amount="lots").status_code == 422
    assert dealer_b.post(url, json={**PURCHASE, "purchaseDate": today(), "reference": "PC-HACK"}).status_code == 422


def test_a_transaction_reference_cannot_be_reused_for_another_sale(dealer_b) -> None:
    assert buy(dealer_b, "o-act-1", transactionRef="TXN-SAME-0001").status_code == 201
    reuse = buy(dealer_b, "o-act-2", transactionRef="TXN-SAME-0001")
    assert reuse.status_code == 409 and reuse.json()["code"] == "duplicate_transaction"
    assert dealer_b.get(f"{API}/dealer/offers/o-act-2").json()["status"] == "active"


def test_other_dealers_offers_cannot_be_purchased(dealer_a, dealer_b) -> None:
    assert buy(dealer_a, "o-act-1").status_code == 404
    assert dealer_b.get(f"{API}/dealer/offers/o-act-1").json()["status"] == "active"


def test_purchase_records_are_immutable_and_unique_per_offer(dealer_b, app) -> None:
    buy(dealer_b)
    for sql in ("UPDATE purchases SET amount = 1", "DELETE FROM purchases"):
        with pytest.raises(DatabaseError, match="immutable"), app.state.db.engine.begin() as conn:
            conn.execute(text(sql))
    with pytest.raises(IntegrityError), app.state.db.engine.begin() as conn:
        conn.execute(text(
            "INSERT INTO purchases (reference, offer_id, dealer_id, transaction_ref, invoice_number, amount, "
            "purchase_date, product_detail, notes, confirmed_at) VALUES ('PC-X', 'o-used', 'dealer-b', 'T-1', 'I-1', 1, "
            "'2026-01-01', 'x', '', '2026-01-01')"))


def test_purchase_is_all_or_nothing(dealer_b, app, monkeypatch) -> None:
    import app.services as svc

    # every generated reference collides with the seeded purchase, so the insert always fails
    monkeypatch.setattr(svc, "_purchase_reference", lambda: "PC-SEED-0001")
    response = buy(dealer_b, "o-act-3")
    assert response.status_code == 500 and response.json()["code"] == "server_error"
    with app.state.db.factory() as db:
        assert db.get(Offer, "o-act-3").status == "active"  # nothing was half-saved
        assert db.scalar(select(DealCode).where(DealCode.offer_id == "o-act-3")).used_at is None
        assert db.scalar(select(Purchase).where(Purchase.offer_id == "o-act-3")) is None


def test_a_concurrent_double_confirmation_gets_a_clean_conflict(dealer_b, app) -> None:
    """Simulates the race: a purchase row already exists although the offer still looks active."""
    with app.state.db.engine.begin() as conn:
        conn.execute(text(
            "INSERT INTO purchases (reference, offer_id, dealer_id, transaction_ref, invoice_number, amount, "
            "purchase_date, product_detail, notes, confirmed_at) VALUES ('PC-RACE', 'o-act-3', 'dealer-b', 'T-3', "
            "'I-3', 26800, '2026-01-01', 'x', '', '2026-01-01')"))
    response = buy(dealer_b, "o-act-3")
    assert response.status_code == 409 and response.json()["code"] == "already_confirmed"


# --------------------------------------------------------------------- leak sweep
def test_no_response_ever_contains_buyer_private_data(dealer_a, dealer_b) -> None:
    calls = [
        dealer_b.get(f"{API}/dealer/pools"), dealer_b.get(f"{API}/dealer/pools/p-wm-chn"),
        dealer_b.get(f"{API}/dealer/bids"), dealer_b.get(f"{API}/dealer/bids/b-2"),
        verify(dealer_b, "BB-7K2Q-41"), verify(dealer_b, "BB-USED-77"), verify(dealer_b, "BB-EXPD-10"),
        dealer_b.get(f"{API}/dealer/offers/o-act-1"), dealer_b.get(f"{API}/auth/me"),
        buy(dealer_b, "o-act-2", transactionRef="TXN-LEAK-0001"), verify(dealer_a, "BB-OTHR-31"),
    ]
    text_all = " ".join(c.text for c in calls)
    for needle in ("98765000", "Priya Sharma", "Rahul Verma", "Meera Iyer", "password", "hash", "$2b$", "BB-7K2Q-41", "buyer-"):
        assert needle not in text_all, needle
