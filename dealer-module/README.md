# BulkBuy Dealer Module (frontend)

React + TypeScript + Vite. Runs in two interchangeable modes behind one `DealerApi` interface:

| Mode | Command | Data comes from |
|---|---|---|
| **mock** (default) | `npm run dev` | sample data in the browser, no server needed |
| **http** | `VITE_API_MODE=http npm run dev` | a real REST backend (see `../docs/API_CONTRACT.md`). Vite proxies `/api` to `BULKBUY_API_PROXY` (default `http://localhost:8000`) so the httpOnly session cookie works without CORS |

Windows PowerShell: `$env:VITE_API_MODE="http"; npm run dev`.

## Run

```bash
npm install
npm run dev          # http://localhost:5173/dealer/login
npm test             # 194 tests in mock mode (+42 against a real backend when BULKBUY_API_URL is set)
npm run typecheck
npm run build
```

The login screen does not display or autofill demo credentials. Mock mode still uses isolated sample data for frontend development; do not treat mock accounts, offers, QR codes, or purchases as production records.

### Run the full stack with the reference backend

```bash
# terminal 1 (in ../dealer-api-reference)
python -m app.seed && uvicorn app.main:app --port 8000
# terminal 2 (here)
VITE_API_MODE=http npm run dev
```

### Run the tests against the real backend

```bash
# terminal 1 (in ../dealer-api-reference): test mode enables the reset endpoint the suite uses
BULKBUY_ENV=test uvicorn app.main:app --port 8777
# terminal 2 (here)
BULKBUY_API_URL=http://localhost:8777 npm test      # PowerShell: $env:BULKBUY_API_URL="http://localhost:8777"; npm test
```

## Screens (all under `/dealer`)

`login`, `register` (only when the admin has enabled registration), `dashboard`, `pools`, `pools/:id` (bid form with review step and live price chart),
`bids` (history with Pending / Approved / Rejected filters; existing API values remain sealed / won / lost), `verify` (camera QR scan or manual code), `offers/:id` (approved offer and validity),
`offers/:id/purchase` (transaction details, final review), `offers/:id/confirmed` (success page with the confirmation reference).
Responsive from phone to desktop; every page has loading, empty, error and success states.

## How the Day 2 requirements are met

Status key: **Done** = implemented and verified; **Reference** = verified against the reference backend only, because the main BulkBuy backend and Users database were not in the uploaded project.

| # | Requirement | Status | Where / verified by |
|---|---|---|---|
| 1 | Login against the Users database, real password verification, sessions | Reference | httpOnly session cookie, bcrypt, hashed token. Contract suite + `dealer-api-reference/tests/test_auth.py`. **Not connected to the main Users DB** (not provided) |
| 2 | Registration only when admin enables it; GSTIN/mobile validation; stored; unverified until approved | Reference | `register-dealer`, `PATCH /admin/settings`, `POST /admin/dealers/{id}/verify`; UI hides the form when closed |
| 3 | Credentials validated by backend, safe errors, unauthorized users blocked | Reference | Identical error for wrong password and unknown email; every dealer route 401/403 tested; `ProtectedRoute` |
| 4 | Available pools from the database with loading/empty/error states | Reference | `listPools`; `PoolsPage` |
| 5 | Product, city, participant count, max, status; no buyer data | Reference | `PoolCard`, `PoolBidPage`; API tests assert the exact field list and a leak sweep |
| 6 | Bid form, validation, review screen, submit via API | Done | `PoolBidPage`; screen + contract tests |
| 7 | Four price fields, live chart, ladder rules, below standard at 20, validated on both sides | Done | `PriceLadder`; `validateBid` (client) and `validate_bid` (server) with the same cases |
| 8 | Bids persisted with dealer, pool, timestamp, status; survive logout/login | Reference | SQLite file verified from a brand-new session; contract test |
| 9 | Immutable bids, one per pool, enforced in the backend | Reference | `409 bid_immutable` for PUT/PATCH/DELETE, DB triggers, unique constraint; tested by direct SQL too |
| 10 | Bid history from the database, filters, dealers see only their own | Reference | `MyBidsPage`; isolation tests for list, get, update and delete |
| 11 | QR page: camera, manual entry, valid / invalid / expired / used, throttling, buyer privacy | Done (camera: see limits) | `VerifyPage`, `QrScanner`; hashed codes, 10 wrong guesses per 15 minutes |
| 12 | Approved offer and validity after verification | Done | `OfferPage`; status computed by the server; expired and used offers cannot be processed |
| 13 | Purchase confirmation: details, review, unique reference, success page, no duplicates, saved | Reference | `PurchasePage`, `PurchaseSuccessPage`; one transaction; unique constraints; immutable rows |

## Project structure

```
src/features/dealer/
  DealerRoutes.tsx        mount at /dealer/*
  types.ts                DealerApi (extended), Pool, Bid, ApprovedOffer, ApiError ...
  api/                    mockApi.ts, httpApi.ts, seed.ts, index.ts (mode switch)
  auth/  lib/  components/  pages/  dealer.css
  __tests__/              contract.ts (shared by mock and http), screens, qr, httpApi, lib ...
```

## Notes

- The existing test cases are retained. The login-screen test now enters credentials manually and asserts that demo-account shortcuts are not rendered. The mock has `mockConfig.requireSession`; unit tests turn it off where appropriate, while contract suites run with it on (like the real server).
- Mock mode stores everything, including SHA-256-hashed demo passwords and codes, in browser storage. It is for development only.
- Sale details typed into the purchase form are kept in `sessionStorage` so a refresh restores them, and are cleared on sign-out.
- The reference backend, API contract and remaining limitations are in the project root README.

## Phase 3 shared-backend status

See [`docs/PHASE3_INTEGRATION_AUDIT.md`](docs/PHASE3_INTEGRATION_AUDIT.md) for the repository-backed schema/API audit and the exact remaining Admin/Buyer backend dependencies. The current shared FastAPI snapshot supports dealer registration/login, pool reads, and four-tier bid submission/history, but it does not yet implement the shared Admin approval contract or Buyer offer/QR/purchase workflow. Do not present mock mode or the reference backend as production integration.


For the latest scope, limitations, and verification record, see [`docs/PHASE3_IMPLEMENTATION_NOTES.md`](docs/PHASE3_IMPLEMENTATION_NOTES.md).
