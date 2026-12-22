# NasserNet audit

Date: 2026-12-22. Audited commit: `372a2d9` (`backend-v2` = `main`). No code was changed in this step.

## Baseline results

| Check | Result |
| --- | --- |
| Backend tests | 553 passed (with grpcio 1.74.0, see E1) |
| Backend ruff lint and format | pass |
| Frontend ESLint, Vitest, build | pass (28 tests) |
| Frontend Prettier check | fails on Windows only: 147 files checked out with CRLF (E2) |
| `pip-audit`, `npm audit` | no known vulnerabilities |
| Secrets in git history (all branches) | none; only `replace-me` style placeholders |

## What works

- **Backend**: catalog, categories, settings, COD orders in one Firestore transaction (server
  prices, stock, yearly order code, 5-minute duplicate lock, honeypot), admin orders with CSV
  export (formula-injection safe), signed Cloudinary uploads, moderated reviews, consented
  events, dashboard with recommendations, `/health`, `/ready`. Per-IP rate limits, body limit,
  security headers, redacted JSON logs, uniform error envelope.
- **Frontend**: full storefront and admin in ar (RTL), fr and en on an in-browser mock.
- **Unmerged work**: branch `feat/integration-and-qa` (2 commits, merges without conflicts) holds
  the `/api/v1` prefix, the axios client, Firebase admin login, protected routes, consented
  analytics and new-order polling. It is reused rather than rewritten.

## Missing or broken on `backend-v2`

| # | Finding |
| --- | --- |
| M1 | API prefix is `/api`, not `/api/v1`. |
| M2 | No new-order summary route for the admin bell. |
| M3 | No seed script (only `set_admin_claim.py`). |
| M4 | No Firestore emulator support or tests: transactions are only tested against fakes. |
| M5 | No end-to-end tests. |
| M6 | The backend dashboard and recommendations are never shown by the admin UI. |
| M7 | UI features with no backend route: order tracking, call log, blacklist, quantity offers, bought together, contact form, review photos. |
| M8 | `returned` parcels: not a backend status; once added, stock must come back and revenue must drop as for a cancellation. |

## Frontend and backend mismatches

| Area | Frontend | Backend |
| --- | --- | --- |
| Order statuses | also `postponed`, `out_for_delivery`, `returned` | 6 statuses only: those updates fail with 422 |
| Submit review | `POST /reviews` | `POST /products/{id}/reviews` |
| List reviews | expects an array | page object `{items, nextCursor, summary}` |
| Admin reviews | expects the product embedded | only `productId` |
| Place order result | expects a full order | `{publicCode, total}` |
| Product form | sends `quantityOffers`, `boughtTogether` | unknown fields are refused (422) |
| Call log, blacklist | `/admin/orders/{id}/calls`, `/admin/blacklist` | no route |
| Errors | one generic message per status | same 409 code for stock, duplicate and unavailable |
| Address | any length | at least 10 characters |
| Honeypot | not sent | `website` expected empty |

## Security findings

| # | Severity | Finding |
| --- | --- | --- |
| S1 | Medium | Firestore rules let anyone read all of `products`: hidden and deleted products, view and click counters. The browser never reads Firestore, so nothing needs this. |
| S2 | Medium | Saving the admin product form writes a stale `stock`, undoing sales made while the form was open (overselling). |
| S3 | Medium | No Content-Security-Policy or other headers prepared for the frontend host. |
| S4 | Low | IDs such as `a/b` or `__x__` in public requests reach Firestore and end as a 500. |
| S5 | Low | Firestore outages and transaction contention answer 500 instead of a retryable 503. |
| S6 | Low | `/admin/products` responses lack `Cache-Control: no-store`. |
| S7 | Low | `orderLocks` documents never expire (hashes only, no personal data). |
| S8 | Info | Rate-limit counters are in memory: on several instances each counts separately. Needs Redis to be strict. |
| S9 | Info | Tests read the real `backend/.env`: `/ready` could reach live Firestore. Fixed on the unmerged branch. |

No admin route lacks authentication: each admin router requires `require_admin` (ID token checked
for revocation, `admin=true` claim). No route trusts client prices.

## Environment

- **E1**: Windows Smart App Control blocks the native file of `grpcio 1.86.1`, so the backend cannot
  start on this PC with a fresh install (the virtualenv in the main folder is affected too).
  `grpcio 1.74.0` is accepted. The setting is left alone; the version is pinned for Windows only.
- **E2**: no `.gitattributes`, so Windows checkouts get CRLF and Prettier fails.

## Needed from the owner

| What | Why | Blocks |
| --- | --- | --- |
| Java 21 | the Firestore emulator needs it | emulator and end-to-end tests |
| Admin account with the `admin` claim | real login check | your manual test only |
| Publish the Firestore rules and indexes | S1, and admin filters need the indexes | production only |
| Telegram token and chat ID | notifications (optional) | nothing |

## Plan

1. Merge `feat/integration-and-qa` locally, then fix M8 and S1 to S7, add the missing routes of M7,
   the seed script and emulator tests.
2. Connect the screens still on the mock (dashboard, call log, blacklist, tracking, offers).
3. Playwright suite against the emulators, then a clean-install run and a security review.

**Left out on purpose**: review photos (an anonymous public upload endpoint is an abuse risk) and
the contact form (no admin screen would show the messages; the page offers WhatsApp instead).
