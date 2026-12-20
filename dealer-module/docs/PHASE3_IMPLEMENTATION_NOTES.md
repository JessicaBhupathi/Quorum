# Dealer Module – implementation notes for this ZIP

## Changes made in this delivery

- My Bids now presents the existing bid lifecycle values with business-facing labels: `sealed` → **Pending**, `won` → **Approved**, and `lost` → **Rejected**. The underlying API values are intentionally unchanged to avoid breaking the current mock/HTTP contract.
- My Bids shows the bid identifier, submission date, pool city, standard price, joined/target buyer counts, and all four stored tier prices. It explicitly tells dealers that submitted bids are locked.
- The Dealer dashboard now reports pending, approved, and rejected counts separately, using the bid records returned by the API.
- Password handling no longer silently truncates passwords to bcrypt's 72-byte limit. Registration rejects passwords longer than 72 UTF-8 bytes; login rejects overlong values; password verification returns false for them.
- Existing backend routes already enforce one bid per dealer/pool with a database unique constraint and reject PUT/PATCH/DELETE attempts on an owned submitted bid with HTTP 409. Those protections were retained.

## Important integration limitations found in the supplied repository

These are not safely solvable by inventing a new schema or unauthenticated Admin APIs:

- The shared FastAPI app has no Admin bid-review/approval endpoints. Therefore a real Admin action cannot currently transition a shared-backend bid from Pending to Approved or Rejected.
- The current backend stores bid wire statuses as `sealed`, `won`, and `lost`; the current Dealer API only creates `sealed` bids. The Approved/Rejected display mapping is ready for those values, but the shared Admin integration needed to write them is absent.
- The supplied shared backend has no Buyer offer/QR/redemption/purchase routes. The Dealer HTTP adapter references these routes, but they are not registered in this FastAPI app.
- The ZIP does not contain the live `backend-api/database/bulk_buying.db`. The available project has no migration history. No production seed data was inserted and no database migration was fabricated.
- The shared `User` model does not have a status/business-name/GST column set; dealer business details currently live in `dealer_profiles`, linked to the shared `users` table. Password hashes are stored in `users.password_hash`.
- `Base.metadata.create_all()` creates missing tables but does not migrate existing tables/columns.

## Verification performed in this environment

- `python -m compileall -q backend-api/backend`: **PASS** (syntax compilation only).
- Structural checks for status labels, tier rendering, immutable-bid route, and bcrypt byte guard: **PASS**.
- `npm ci --no-audit --no-fund`: **NOT COMPLETED**; command timed out while attempting dependency installation. Consequently TypeScript, Vitest, and production build were **NOT RUN**.
- Backend runtime/API tests: **NOT RUN** because this environment does not have the backend dependencies installed (including bcrypt), and the ZIP does not include the live database.

Do not treat this document as proof of end-to-end Admin/Dealer/Buyer integration. The missing shared Admin and Buyer contracts must be supplied by the team before that integration can be completed safely.
