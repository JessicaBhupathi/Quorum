# BulkBuy Dealer Module — Phase 3 integration audit

**Audit source:** the supplied `Quorum.zip`, checked on branch `member-3(dealer)` at commit `478d577` (`Integrate dealer module with shared backend`).

**Outcome:** the current repository contains a partial Dealer-to-FastAPI integration, but it does not contain the complete shared Admin/Buyer backend described in the Phase 3 request. A production end-to-end integration cannot be truthfully marked complete from this repository snapshot. No database migration or shared-backend schema rewrite was performed during this audit.

## Repository and working-tree safety

- Current branch: `member-3(dealer)`; HEAD matches `origin/member-3(dealer)` at `478d577`.
- Existing uncommitted changes are present in Admin HTML/CSS/JS and shared backend files. Their meaningful diff is line-ending-only when compared with HEAD (`git diff --ignore-space-at-eol`); those files were left untouched.
- Existing Dealer implementation and its `DealerApi` abstraction were retained.
- Login-page demo-account shortcuts were removed. The login form itself and mock API remain available for development/testing.

## Actual backend/database found

| Area | What is present in this repository | Phase 3 implication |
|---|---|---|
| Database | SQLAlchemy configured with a hard-coded SQLite URL: `backend-api/database/bulk_buying.db` | No PostgreSQL configuration or deployment database URL is present. The ZIP's database directory contains no `bulk_buying.db`, so live records/schema could not be inspected. |
| Schema management | `Base.metadata.create_all(bind=engine)` in `backend-api/backend/app/main.py` | No Alembic configuration or migration history was found. `create_all` does not migrate existing columns/tables. |
| Users | `models.User`: `user_id`, `name`, `email`, `password_hash`, `role`, `created_at` | The supplied team-leader shape (`id`, `password`, `business_name`, `gst_number`, `status`) is not the model in this snapshot. There is no status field on User. |
| Pools | `models.Pool` plus `models.Product` and `PoolMember` | This is a product-linked schema (`pool_id`, `product_id`, `target_buyers`, `current_buyers`, etc.), not the flat team-leader pool shape (`id`, `product_name`, `target_qty`, `joined_qty`, `base_price`, `deadline`). Existing dealer pool serialization derives product fields by joining through `Product`. |
| Bids | No shared `Bids` model/table exists in `models.py` | Dealer bids currently use separate `dealer_bids` and `dealer_bid_tiers` tables. Admin's shared `GET /api/admin/bids` and approve/reject routes are not implemented in FastAPI. |
| Dealer profile/session/settings | `dealer_profiles`, `dealer_sessions`, and `dealer_settings` are separate dealer-specific tables in `dealer_models.py` | Dealer profile verification is a Boolean separate from `users.status`; registration setting is not wired to an existing Admin settings store. |
| Authentication | Dealer-only bcrypt password verification and hashed opaque server session cookie in `dealer_auth.py` / `security.py` | No shared Admin/Buyer auth implementation or common JWT/session dependency is present in this snapshot. The Dealer implementation is not yet demonstrably reusing a team-wide auth system. |
| Admin routes | `GET /api/admin/users` only, without Admin authentication; no Admin login, dealer status update, pools CRUD, bid review, or registration-setting endpoints | The Admin module's expected API contract is not implemented by the FastAPI app. |
| Buyer routes | Basic unauthenticated `GET /api/buyer/products` and `GET /api/buyer/pools` | No Buyer-side offer approval, QR/code generation, redemption, or purchase API exists in this snapshot. |
| Redemptions/offers/purchases | No corresponding shared models or routes found | QR verification and purchase calls from the Dealer HTTP adapter have no matching routes in this FastAPI app. |

## Dealer endpoints currently implemented

The current FastAPI app includes:

- `GET /api/v1/public/settings`
- `POST /api/v1/auth/register-dealer`
- `POST /api/v1/auth/login`
- `GET /api/v1/auth/me`
- `POST /api/v1/auth/logout`
- `GET /api/v1/dealer/pools` and `GET /api/v1/dealer/pools/{pool_id}`
- `POST /api/v1/dealer/pools/{pool_id}/bids`
- `GET /api/v1/dealer/bids` and `GET /api/v1/dealer/bids/{bid_id}`
- `PUT/PATCH/DELETE /api/v1/dealer/bids/{bid_id}` return an immutable-bid conflict for an owned bid

The four-tier bid values are stored in `dealer_bid_tiers`, and one bid per dealer/pool is protected by a unique constraint. The pool list filters to open/bidding pools with a future `closes_at` value.

## Contract gaps

The existing `dealer-module/docs/API_CONTRACT.md` additionally requires the following routes, which are not registered by `backend-api/backend/app/main.py`:

- `POST /api/v1/dealer/verify-code`
- `GET /api/v1/dealer/offers/{offerId}`
- `POST /api/v1/dealer/offers/{offerId}/purchase`
- `PATCH /api/v1/admin/settings`
- `POST /api/v1/admin/dealers/{id}/verify`

The team-leader Admin paths supplied in the task (`/api/admin/login`, `/api/admin/users`, `/api/admin/dealers/:id`, `/api/admin/pools`, `/api/admin/bids`) are also not fully implemented by this FastAPI app. Only the unauthenticated `GET /api/admin/users` exists. The Admin frontend currently contains localStorage fallback data and uses `http://localhost:5000/api`, while the FastAPI app has no configured matching server on port 5000 in the checked-in code.

## Safe implementation decision

The current Dealer implementation already reads the repository's existing `User`, `Pool`, and `Product` data, but its bid/profile/session/settings tables are not equivalent to the requested shared `Bids`, `Users.status`, and Admin settings schema. Replacing or merging these structures without the actual live database, migration history, Admin authorization rules, and Buyer offer/redemption contract risks breaking team data and other modules.

For that reason, this audit deliberately does **not**:

- create a second production database;
- rename or replace existing `users`, `pools`, or dealer tables;
- invent a `Bids` schema or migrate dealer bids into it without the Admin module's agreed model;
- add unauthenticated Admin mutation endpoints;
- fabricate Buyer-generated QR codes, approved offers, or purchase confirmations;
- claim the reference SQLite backend is the team's production database.

## Required backend-team inputs to finish Phase 3

1. Confirm the authoritative database engine, connection configuration, and actual deployed schema/migration history; provide a sanitized schema dump or migration files.
2. Confirm whether the canonical user primary key/password/status columns are `user_id/password_hash/verified` or `id/password/status`, and provide the shared authentication dependency/session/JWT contract.
3. Provide the canonical Pool/Product relationship and field mapping, including pool city and deadline semantics.
4. Provide the canonical shared Bids model, status lifecycle, and how four buyer-count price tiers are represented. Confirm whether Admin consumes `offered_price` or the tier rows.
5. Provide authenticated Admin routes and authorization rules for dealer approval, registration enablement, bid review, and pool management.
6. Provide Buyer-side offer creation, QR/code payload, redemption ownership, validity/expiration, and transaction semantics.
7. Confirm the purchase record fields and which Admin/Buyer screens must display them.

Once these contracts are available, implement additive migrations and route adapters against the canonical schema, then run the full Admin → Dealer → Buyer → purchase integration suite against the shared database.

## Verification limitation in this environment

The supplied ZIP contains Windows-installed `node_modules`/virtual-environment artifacts. The frontend's Linux test runner could not start because the Rollup Linux optional native package is absent. An `npm ci` attempt could not complete within the available environment, and offline installation lacked cached packages. The backend virtual environment contains Windows executables and cannot run in this Linux container. Therefore no passing test/build/backend result is claimed by this audit.
