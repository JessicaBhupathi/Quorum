# BulkBuy dealer API: reference implementation

A small FastAPI + SQLAlchemy + SQLite service that implements `docs/API_CONTRACT.md`. It exists so the dealer frontend
could be tested against a real server and a real database. **It is not the main BulkBuy backend** and its `users`
table is a stand-in for the main Users database (see the mapping table in the contract).

## Run

```bash
python -m venv .venv && source .venv/bin/activate        # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m app.seed                  # creates dealer_reference.db with demo data (needs no production secrets)
uvicorn app.main:app --port 8000    # http://localhost:8000/docs
python -m pytest                    # 89 tests, in-memory SQLite
```

Demo users (password `DemoPass123!`): `dealer-a@demo.in`, `dealer-b@demo.in`, `dealer-c@demo.in`, `admin@demo.in`.
Demo deal codes for Dealer B: `BB-7K2Q-41` (active), `BB-9M4R-52` and `BB-3C8W-63` (active), `BB-EXPD-10` (expired), `BB-USED-77` (already used).
Dealer A's `BB-OTHR-31` is invalid for everyone else.

## Configuration (environment variables, no secrets in code)

| Variable | Default | Notes |
|---|---|---|
| `BULKBUY_ENV` | `dev` | `prod`/`staging` require a real pepper and set the `Secure` cookie flag. `test` enables `POST /api/v1/dev/reset` |
| `BULKBUY_DATABASE_URL` | `sqlite:///./dealer_reference.db` | |
| `BULKBUY_CODE_PEPPER` | dev-only default | Required, 32+ random characters, in production |
| `BULKBUY_SESSION_HOURS` | `8` | |

Never run with `BULKBUY_ENV=test` outside tests: the reset endpoint wipes the database. The seed data is demo data only.

## What the database enforces by itself

Unique `(pool, dealer)` bids, unique purchase per offer and per `(dealer, transaction reference)`, foreign keys, and triggers that
abort any `UPDATE`/`DELETE` of a submitted bid's prices, owner, pool or time and of any purchase record.

## Not included

Admin UI, offer/code generation, login rate limiting, PostgreSQL trigger equivalents, migrations (Alembic).
