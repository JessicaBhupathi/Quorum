# BulkBuy Dealer Module: Phase 2

```
bulkbuy-web/            React + TypeScript + Vite dealer frontend  (see its README)
dealer-api-reference/   FastAPI + SQLite reference backend that implements the contract (see its README)
docs/API_CONTRACT.md    the API the main BulkBuy backend must provide
```

## Important: what is and is not integrated

The uploaded project contained **only the frontend**. The main BulkBuy backend, its Users database, its authentication system and its
buyer-pool APIs were not included, so **nothing here is connected to them**. What was built instead:

1. A frontend `DealerApi` extended for Day 2, with two interchangeable implementations: the browser **mock** and a real **HTTP adapter**.
2. A **reference backend** that implements the backend rules for real (bcrypt passwords, server-side sessions, admin-gated registration, immutable bids
   enforced by the database, dealer data isolation, hashed deal codes, throttling, one-transaction purchase confirmation). It has its own SQLite `users`
   table only as a stand-in for your Users database.
3. A written contract and a **table mapping each reference table onto the main database**, plus a test suite your real backend can be run against.

To integrate: implement `docs/API_CONTRACT.md` inside the main backend (reusing its Users table and auth), then run
`BULKBUY_API_URL=<your server> npm test` in `bulkbuy-web` (the reset endpoint is only needed for the contract suite; see its README).

## Quick start

```bash
# frontend only, with sample data
cd bulkbuy-web && npm install && npm run dev

# full stack
cd dealer-api-reference && python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt
python -m app.seed && uvicorn app.main:app --port 8000
cd ../bulkbuy-web && VITE_API_MODE=http npm run dev
```

## Verification results

| Check | Result |
|---|---|
| Frontend type check | clean |
| Frontend tests, mock mode | 194 passed (includes your original 73, unchanged) |
| Frontend tests against the reference backend over HTTP | 236 passed (the 194 plus 42 that need a live server) |
| Backend tests | 89 passed |
| Production build (mock and http modes) | succeeds |
| Dev setup (Vite proxy to backend, cookie session) | verified with real requests |
| Mutation checks | 11 deliberate backend and 10 frontend security/rule breakages: each was caught by a test |

## Remaining limitations

- **Main backend integration is not done** (see above). The reference backend must be replaced by, or merged into, the main one.
- Reference backend tested on **SQLite only**. The immutability triggers are SQLite syntax; PostgreSQL needs equivalents (noted in the contract). No migrations tool.
- **Camera scanning is tested only with simulated cameras** (jsdom). It has not been tried on real phones. It needs https or localhost, and falls back from the browser's
  `BarcodeDetector` to the `jsQR` library. Manual entry always works.
- **Layout and responsive design were not checked in a real browser** (no screenshots were possible). CSS media queries are in place.
- No admin screens: toggling registration and approving dealers is done through the API. Offer and deal-code generation, and `won`/`lost` outcomes, belong to the
  buyer and admin modules (seeded here).
- No login rate limiting (only deal-code guesses are throttled). Add it in the main backend.
- If the web app is ever served from a different origin than the API, CORS and `SameSite=None; Secure` cookies must be configured; the current design assumes same-origin.
- The offer countdown on screen uses the browser clock for display only; the server's clock decides whether an offer is expired.
- Google Fonts are loaded from the internet; offline the system font is used.
