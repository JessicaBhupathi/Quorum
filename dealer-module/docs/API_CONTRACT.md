# BulkBuy Dealer API contract (v1)

This is what the dealer frontend needs from the **main BulkBuy backend**. The frontend implements it in
`bulkbuy-web/src/features/dealer/api/httpApi.ts` (`DealerApi`), and `dealer-api-reference/` is a working
implementation that passes the same 36-test behaviour contract (`contract.ts`, plus 6 server-only checks). Any backend that passes that suite is
a drop-in replacement.

## Conventions

| Topic | Rule |
|---|---|
| Base path | `/api/v1`, same origin as the web app (use a reverse proxy; Vite does this in development) |
| JSON | camelCase fields, ISO-8601 UTC timestamps ending in `Z`, money as whole rupees (integers) |
| Session | Server-side session in an **httpOnly, SameSite=Lax** cookie (`Secure` in production). Only a hash of the token is stored. 8 h lifetime. No token is ever in a response body or readable by scripts |
| CSRF | Every `POST/PUT/PATCH/DELETE` must carry `X-Requested-With: bulkbuy`, otherwise `403 csrf` |
| Authorization | Role and dealer identity always come from the session, never from the request. Dealer ids in URLs or bodies are ignored or checked against the session |
| Errors | `{ "code": "...", "message": "...", "fields": { "fieldName": "message" } }` (`fields` only for validation) |

### Error codes

| HTTP | `code` | Meaning |
|---|---|---|
| 401 | `unauthorized` | No or expired session |
| 401 | `invalid_credentials` | Wrong email or password (identical for unknown emails) |
| 403 | `forbidden` / `csrf` | Wrong role / missing CSRF header |
| 403 | `not_verified` | Dealer not yet approved by an admin (browsing allowed; bidding, code checks, purchases are not) |
| 403 | `registration_disabled` | Admin has closed dealer registration |
| 404 | `not_found` | Unknown **or someone else's** resource (never reveals which) |
| 404 | `invalid_code` | Unknown, malformed or another dealer's deal code (one identical response) |
| 409 | `email_taken`, `already_bid`, `pool_closed`, `bid_immutable`, `already_confirmed`, `offer_expired`, `duplicate_transaction` | State conflicts |
| 422 | `invalid_input`, `invalid_bid`, `amount_mismatch` | Validation, with `fields` |
| 429 | `too_many_attempts` | 10 wrong deal codes in 15 minutes |

## Endpoints

| Method and path | Who | Purpose |
|---|---|---|
| `GET /public/settings` | anyone | `{ registrationEnabled }` |
| `POST /auth/register-dealer` | anyone, only if enabled | Create an **unverified** dealer and sign in. Body: `businessName, ownerName, phone, email, city, gstin, password`. Unknown fields (`verified`, `role`) are rejected |
| `POST /auth/login` | anyone | `{ email, password }` -> dealer (+ `role`). Sets the cookie |
| `GET /auth/me` | signed in | Current user (+ `role`) |
| `POST /auth/logout` | signed in | 204, session deleted server-side |
| `GET /dealer/pools?category=&city=` | dealer | Eligible pools only (status `open`/`bidding`, not past `closesAt`) |
| `GET /dealer/pools/{id}` | dealer | One pool (any status). Counts only, never buyers |
| `POST /dealer/pools/{id}/bids` | verified dealer | `{ prices: {"5":n,"10":n,"15":n,"20":n}, stockConfirmed }` -> 201 sealed bid |
| `GET /dealer/bids` | dealer | **Own** bids with their pool, newest first |
| `GET /dealer/bids/{id}` | dealer | One own bid, else 404 |
| `PUT/PATCH/DELETE /dealer/bids/{id}` | dealer | Always `409 bid_immutable` (404 if not own) |
| `POST /dealer/verify-code` | verified dealer | `{ code }` -> approved offer (below) |
| `GET /dealer/offers/{offerId}` | dealer | Own offer, same shape; 404 otherwise |
| `POST /dealer/offers/{offerId}/purchase` | verified dealer | Confirm the showroom sale -> 201 purchase summary |
| `PATCH /admin/settings` | admin | `{ dealerRegistrationEnabled }` |
| `POST /admin/dealers/{id}/verify` | admin | Approve a dealer |

### Bid rules (enforced on the server)

Whole rupees; price at 5 >= 10 >= 15 >= 20 buyers; no price above the pool's standard price; the 20-buyer price strictly
below it; stock confirmed; one bid per dealer per pool (unique constraint, race-safe); pool must be open and not expired.
A submitted bid's prices, owner, pool and timestamp can never change; only an admin may later set `status` to `won` or `lost`.

### Approved offer (returned by `verify-code` and `offers/{id}`)

```json
{ "offerId": "o-act-1", "reference": "OF-1001", "product": "Washing machines", "poolId": "p-wm-chn",
  "poolRef": "P-WM-CHN", "approvedPrice": 26800, "deposit": 500, "balanceDue": 26300,
  "validUntil": "2026-12-20T10:00:00.000Z", "status": "active", "buyerName": "Priya S.", "purchase": null }
```

`status` is computed by the server: `used` (purchase exists), `expired` (past `validUntil` or cancelled), else `active`.
`buyerName` is first name plus last initial. **Never returned:** buyer phone, full name, password, the deal code, any hash.
`purchase` is `{ reference, confirmedAt, transactionRef, invoiceNumber, amount, purchaseDate, productDetail }` once sold.

### Purchase confirmation rules

Body: `transactionRef` (6-40 letters/digits/`-_/`), `invoiceNumber` (3-40), `amount` (must equal `approvedPrice`),
`purchaseDate` (`YYYY-MM-DD`; not later than UTC+14 "today" and not more than a day before the offer date),
`productDetail` (3-200), `notes` (optional, up to 300). The offer must be `active`. One purchase per offer (unique),
one use per `(dealer, transactionRef)`. The purchase row, offer status and code usage are written in **one transaction**.
Reference format: `PC-YYYYMMDD-XXXXXX` (random, unique). Purchase rows are immutable.

### Deal codes and QR payloads

A code looks like `BB-7K2Q-41`. A QR code may contain the code alone or any text/URL containing it (the frontend extracts it).
Store only `HMAC-SHA256(serverPepper, code)`; never the plaintext. Wrong guesses are throttled per dealer (429).

## Mapping onto the main BulkBuy database (what to connect)

The reference backend uses its own SQLite file **only as a stand-in**. In the real system reuse what already exists:

| Reference table | Use the main system's equivalent | Needed from the main system |
|---|---|---|
| `users` (role `dealer`/`admin`, bcrypt hash, `verified`) | The existing **Users** table | Add dealer columns if missing: business name, owner name, phone, city, GSTIN, `verified`. Reuse its password hashing and session/JWT layer, then expose `/auth/*` as above |
| `settings.dealer_registration_enabled` | Admin settings store | An admin screen or API that flips it |
| `pools` | The buyer-pool tables | A read API for dealers returning only the pool fields above (no buyer rows) |
| `bids`, `bid_tiers` | Bids (new) | Admin action that sets `won`/`lost` and creates offers |
| `offers`, `deal_codes`, `buyers` | Buyer-side offer and QR generation | Generate the hashed code and `validUntil` when a buyer accepts an offer |
| `purchases` | Purchases (new) | Downstream settlement of the deposit and success fee |

PostgreSQL: the unique constraints and foreign keys are portable. The SQLite immutability triggers in `app/db.py` need
a PostgreSQL trigger function (`RAISE EXCEPTION`) or `REVOKE UPDATE, DELETE` on those tables. Not done here.

## Missing dependencies (not in the uploaded project)

The main BulkBuy backend, its Users database and auth system, the buyer-pool APIs, buyer-side offer/QR generation,
and an admin console. Until these exist the dealer frontend runs against the browser mock or the reference backend.
