# Backend

FastAPI service for NasserNet (Python 3.11). It is the only layer that accesses Firebase Firestore with privileged credentials and serves the storefront and admin clients.

- `app/main.py` — FastAPI app, `/health`, CORS, error handlers, and structured request logging
- `app/core/` — `config.py` (pydantic-settings), `logging.py` (JSON logs + middleware), `firebase.py`, and `security.py` (Firebase ID-token auth and the `require_admin` dependency)
- `app/routers/` → `app/services/` → `app/repositories/` — HTTP routes, business rules, and Firestore access. The product catalog (products and categories) is implemented; orders, reviews, analytics, and settings are still placeholders
- `app/schemas/` — Pydantic models mirroring `docs/data-model.md`, plus admin request bodies
- `tests/` — pytest suite; catalog tests run against in-memory repositories (`tests/fakes.py`), so no Firebase project is needed
- `requirements.txt` — pinned runtime dependencies for Python 3.11 (what Vercel and the Dockerfile install)
- `requirements-dev.txt` — runtime plus test and lint tools
- `.env.example` — environment template (`backend/.env` is git-ignored)

## Run locally (Windows PowerShell)

```powershell
cd C:\Users\zaidz\Desktop\web\NasserNet\backend
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc
- Health check: http://localhost:8000/health

Calling `.\.venv\Scripts\python.exe` directly avoids PowerShell execution-policy issues with `Activate.ps1`. If you prefer an activated shell, run `Set-ExecutionPolicy -Scope Process Bypass` once in that PowerShell window, then `.\.venv\Scripts\Activate.ps1`.

## Catalog API

Every API route is under `/api` (set the frontend's `VITE_API_URL` to `<backend>/api`).
`/health`, `/docs` and `/redoc` stay at the root.

Public (no auth). Successful responses send
`Cache-Control: public, max-age=0, s-maxage=60, stale-while-revalidate=300`, so the CDN
serves them for a minute and refreshes in the background; errors are never cached.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/categories` | All categories by ascending `order` |
| GET | `/api/categories/{slug}` | One category |
| GET | `/api/products` | Active products, `{ items, nextCursor }`. See the query below |
| GET | `/api/products/{slug}` | One active product plus `related` (same category first, best sellers first, up to 8); inactive → 404 |
| GET | `/api/settings/public` | Store name, WhatsApp, delivery fee, free-delivery threshold, banner, social links; 503 until `settings/store` exists |

`GET /api/products` query, all optional and combinable:

| Parameter | Meaning |
| --- | --- |
| `category` | Category slug (unknown → 404) |
| `min_price`, `max_price` | Bounds on `priceAfter`, integer MAD |
| `in_stock` | `true`: `stock > 0`; `false`: sold out |
| `on_sale` | `true`: `priceAfter < priceBefore` |
| `featured` | `isFeatured` |
| `q`, `lang` | Words that must all appear in the title in `lang` (`ar`, `fr`, `en`; default `fr`). Ignores case, accents and Arabic diacritics |
| `sort` | `newest` (default), `price_asc`, `price_desc`, `discount`, `rating`, `best_selling` |
| `limit`, `cursor` | Page size 1–100 (default 20); pass `nextCursor` back as `cursor` with the same `sort` |

The service reads the active catalog with one indexed query and filters, sorts and
searches it in memory (`app/services/catalog.py`), so every combination works without
extra composite indexes. Public responses never include internal fields (`views`,
`clicks`, order `adminNotes`).

Admin (`Authorization: Bearer <Firebase ID token>` of a user with the `admin=true` claim,
set with `scripts/set_admin_claim.py`; missing/invalid token → 401, not admin → 403):

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/admin/products` | All products newest first, soft-deleted ones included (`deletedAt`). Query: `isActive`, `categoryId`, `limit`, `cursor` |
| POST | `/api/admin/products` | Create. Backend sets `slug` (if empty), `discountPercent`, counters, timestamps |
| GET | `/api/admin/products/{id}` | One product |
| PUT | `/api/admin/products/{id}` | Replace every editable field (`isActive`, `isFeatured` required); omitting `slug` keeps it |
| PATCH | `/api/admin/products/{id}` | Only the fields sent |
| PATCH | `/api/admin/products/{id}/active` | `{ isActive }` |
| DELETE | `/api/admin/products/{id}` | `{ id, softDeleted }`: removed, or, if any order contains it, hidden for good (`isActive=false`, `isFeatured=false`, `deletedAt`). A deleted product can no longer be edited (409) |
| GET / POST | `/api/admin/categories` | List (no cache) / create (slug generated from the French name if empty) |
| GET / PATCH / DELETE | `/api/admin/categories/{id}` | DELETE returns 409 while a product that is not soft-deleted uses the category |
| GET / PUT | `/api/admin/settings` | The whole `settings/store` document. GET is 404 until the first PUT |
| POST | `/api/admin/uploads/sign` | Cloudinary upload signature, see below |

Validation (422 otherwise):

- `title`, `description` (products) and `name` (categories) need French text; Arabic and
  English may be empty, and the storefront then shows French. Limits: 150 / 5000 / 80
  characters per language.
- `priceAfter <= priceBefore` (checked against the stored product on PATCH), whole MAD
  from 0 to 1,000,000; `stock` 0–100,000; up to 10 `https://` images; up to 50 variants,
  each with a size or a color, no repeats. `discountPercent` and the counters are always
  computed by the backend and refused if sent.
- Slugs: lowercase `a-z0-9` words joined by `-`, up to 80 characters. Left empty, one is
  made from the French text (`Écouteurs sans fil` → `ecouteurs-sans-fil`) and made unique
  with `-2`, `-3`, ...; an explicit slug that is taken is a 409. Renaming never changes
  the slug, so product URLs stay stable.
- Settings: `whatsappNumber` is normalized (Moroccan formats to `+212...`, otherwise
  E.164); social links must be `https://` or empty; banner up to 200 characters.

`categoryId` must exist (422).

### Image uploads

`POST /api/admin/uploads/sign` returns `{ uploadUrl, cloudName, apiKey, timestamp,
signature, folder, allowedFormats, maxFileSize }`. The browser posts the file with those
fields straight to Cloudinary, so neither the file nor the API secret goes through the
API. The signature fixes the folder (`nassernet/products`) and the formats (jpg, png,
webp) and expires after an hour. The upload API has no signed size parameter, so the
5 MB cap is checked in the browser only. Without `CLOUDINARY_*` variables the endpoint
answers 503.

## Orders API

`POST /api/orders` (public, 5 per IP per 10 minutes) places a Cash-on-Delivery order:

- Body: `items` (1–20 lines of `{ productId, variant, qty }`, qty 1–10), `customer`
  (`fullName` ≥ 3, `phone` matching `^(?:\+212|00212|0)[5-7]\d{8}$` and stored as
  `+212XXXXXXXXX`, `city`, `address` ≥ 10, `notes`), `lang`, and `website`, a honeypot
  that must stay empty (400 if filled). Unknown fields, such as a `price` or `total`, are
  ignored: prices always come from Firestore.
- One Firestore transaction reads each product (must be active, variant must exist, enough
  stock across all lines of that product), prices it at `priceAfter`, takes the delivery fee
  from `settings/store` (free at or above `freeDeliveryThreshold`), decrements `stock`,
  increments `soldCount`, takes the next number from `counters/orders-{year}` for the code
  `NN-{year}-{000001}`, and creates the order (`status: "new"`, `paymentMethod: "cod"`).
- The same phone ordering the same items within 5 minutes gets 409 (`orderLocks/{sha256}`,
  checked in the same transaction).
- Responds `201 { "publicCode", "total" }`, then sends the Telegram message
  (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`) in a background task. A Telegram failure is
  logged and never fails the order.
- Errors: 409 for out of stock / unavailable product (`details.productId`, and
  `details.available` for stock), 409 for a duplicate, 422 for invalid input, 503 while
  `settings/store` does not exist.

Admin (`require_admin`; responses are `Cache-Control: no-store`):

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/admin/orders` | Newest first. Query: `status`, `from`, `to` (ISO 8601, `to` exclusive), `search` (name or any phone format), `limit`, `cursor` |
| GET | `/api/admin/orders/export.csv` | Same filters, every match, UTF-8 CSV with BOM; cells that start like a formula are prefixed with `'` |
| GET | `/api/admin/orders/{id}` | One order, `adminNotes` included |
| PATCH | `/api/admin/orders/{id}` | `{ status?, adminNotes? }`. `cancelled` returns the stock (and `soldCount`) in a transaction; a cancelled order cannot be reopened (409) |
| DELETE | `/api/admin/orders/{id}` | Permanent; does not touch stock (cancel first) |

`search` runs over the orders that match the Firestore filters, so narrow it with `from` /
`status` once the store has many thousands of orders.

## Reviews API

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/api/products/{id}/reviews` | public | Approved reviews only, newest first, `limit` (1–50, default 10) and `cursor`, plus `summary { average, count, distribution }` |
| POST | `/api/products/{id}/reviews` | public, 3 per IP per hour | `{ authorName (2–60), rating (1–5), comment (≤ 1000), website }`; text is HTML-stripped, `website` is a honeypot (400 if filled). Saves `pending` and answers `201 { status: "pending", messageKey: "reviews.submitted.pending" }` |
| GET | `/api/admin/reviews?status=` | admin | `pending`, `approved` or `rejected` (all when omitted), cursor pages |
| PATCH | `/api/admin/reviews/{id}` | admin | `{ status: "approved" \| "rejected" }` |
| DELETE | `/api/admin/reviews/{id}` | admin | 204 |

Approving, rejecting an approved review, or deleting an approved one updates the
product's `ratingCounts` (per star), `ratingCount` and `ratingAvg` in the same Firestore
transaction as the review change. A new review triggers the optional Telegram
notification.

## Analytics and dashboard

`POST /api/events` (public) takes `{ sessionId, lang, events: [{ type, productId }] }`, at
most 20 events of `product_view`, `product_click`, `add_to_cart` or `checkout_start`
(anything else is 422; `order_placed` is written by `POST /api/orders` itself when the
order carries a `sessionId`). The storefront calls it only after analytics consent and
`sessionId` is required. Requests from bots (User-Agent check, or no User-Agent) and
repeats of the same session + product + type within 30 minutes are skipped silently.
Views and clicks are atomic `Increment`s on the product and in `dailyStats`. Answers
`202 { accepted, skipped }`.

`GET /api/admin/dashboard?range=7d|30d|90d` (admin, cached 60 s per process) returns KPIs
(orders, revenue without cancelled orders, average order value, new orders waiting,
conversion = orders / sessions with a product view, cancellation rate), a daily series,
best selling / most clicked / most viewed products, products with stock ≤ 5, and
recommendations from `app/services/recommendations.py` (`type`, `productId`,
`messageKey`, `params`, `severity`). It reads only `dailyStats` (≤ 90 documents), one
count aggregation and the active catalog. There is no "flagged order" field yet, so
revenue excludes cancelled orders only.

## Tests and lint

```powershell
.\.venv\Scripts\python.exe -m pytest --cov
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
```

Configuration is read from environment variables, falling back to `backend/.env`. Deployment (Vercel, or Docker on Render) and every variable are described in [docs/backend-deploy.md](../docs/backend-deploy.md); every endpoint is listed in [docs/api-endpoints.md](../docs/api-endpoints.md).
