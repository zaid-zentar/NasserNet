# NasserNet API endpoints

Base URL: the backend origin, e.g. `https://api.example.com`. Every API route is under
`/api/v1`; `/health` and `/ready` are at the root.

**Auth**: `public` needs nothing. `admin` needs `Authorization: Bearer <Firebase ID token>`
of a user with the custom claim `admin=true` (missing or invalid token → 401, not an
admin → 403).

**Limits**: every public route shares 120 requests per minute per IP. Some routes
have their own limit per IP: placing an order (5 per 10 minutes), tracking one (10 per 10
minutes) and submitting a review (3 per hour). Admin routes, `/health` and `/ready` are not rate limited.

**Errors** always look like `{ "error": { "code", "message", "details" }, "request_id" }`,
including validation errors (422), unknown routes (404) and wrong methods (405).

A `503` (`service_unavailable`, with `Retry-After`) means Firestore is unreachable or busy:
nothing was saved and the request can be sent again.

## System

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` | public | Liveness: always fast, touches no database. Use it for platform health checks. |
| GET | `/ready` | public | Readiness: reads one Firestore document (cached 10 s); 503 if Firestore is unreachable. |
| GET | `/docs`, `/redoc`, `/openapi.json` | public | Swagger UI, ReDoc and the schema. Only when `ENV=development`. |

## Catalog (storefront)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/products` | public | Active products: filters, 6 sorts, title search in ar/fr/en, cursor pages. CDN-cached 60 s. |
| GET | `/api/v1/products/{slug}` | public | One active product with up to 8 related products. |
| GET | `/api/v1/categories` | public | All categories in display order. |
| GET | `/api/v1/categories/{slug}` | public | One category. |
| GET | `/api/v1/settings/public` | public | Store name, WhatsApp, delivery fee, free-delivery threshold, banner, social links (503 until saved once). |

## Orders

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/v1/orders` | public, 5 per 10 min | Place a COD order: server-side prices, stock reserved in one transaction; returns `{ publicCode, total }`. |
| POST | `/api/v1/orders/track` | public, 10 per 10 min | Status, items and amounts of the order matching `{ code, phone }`; no personal data. Same 404 for a wrong code or phone. |
| GET | `/api/v1/admin/orders` | admin | List orders newest first: `status`, `from`, `to`, code, name, city or phone `search`, cursor pages. |
| GET | `/api/v1/admin/orders/export.csv` | admin | The same filters as a UTF-8 CSV download. |
| GET | `/api/v1/admin/orders/summary` | admin | `since=<ISO time>`: count and latest 5 orders placed after it, plus `serverTime` for the next poll. |
| GET | `/api/v1/admin/orders/{order_id}` | admin | One order, internal notes included. |
| PATCH | `/api/v1/admin/orders/{order_id}` | admin | Change status or admin notes; `cancelled` and `returned` put the stock back and are final. |
| POST | `/api/v1/admin/orders/{order_id}/calls` | admin | Log a confirmation call `{ outcome, nextCallAt, note }`; 409 when the order no longer waits for a call. |
| DELETE | `/api/v1/admin/orders/{order_id}` | admin | Delete an order permanently. |

## Blacklist

Flagged numbers can still order: the admin sees the flag and decides on the phone.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/blacklist` | admin | Flagged phone numbers, newest first. |
| POST | `/api/v1/admin/blacklist` | admin | Flag `{ phone, reason }`; 409 `already_blacklisted` when listed. |
| DELETE | `/api/v1/admin/blacklist/{entry_id}` | admin | Remove a number. |

## Reviews

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/products/{product_id}/reviews` | public | Approved reviews newest first, with average, count and per-star distribution. |
| POST | `/api/v1/products/{product_id}/reviews` | public, 3 per hour | Submit a review (saved as pending); returns a translatable `messageKey`. |
| GET | `/api/v1/admin/reviews` | admin | List reviews by `status` (pending, approved, rejected), cursor pages. |
| PATCH | `/api/v1/admin/reviews/{review_id}` | admin | Approve or reject; updates the product rating in a transaction. |
| DELETE | `/api/v1/admin/reviews/{review_id}` | admin | Delete a review; an approved one leaves the product rating. |

## Analytics

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/v1/events` | public | Up to 20 analytics events (after cookie consent); bots and 30-minute repeats are skipped. JSON body as `application/json` or `text/plain` (`navigator.sendBeacon`). |
| GET | `/api/v1/admin/dashboard` | admin | KPIs, daily series, top products, low stock and recommendations for `range=7d\|30d\|90d` (cached 60 s). |

## Admin catalog and settings

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/products` | admin | All products, inactive and soft-deleted included, cursor pages. |
| POST | `/api/v1/admin/products` | admin | Create a product; slug generated from the French title when empty. |
| GET | `/api/v1/admin/products/{product_id}` | admin | One product with internal counters. |
| PUT | `/api/v1/admin/products/{product_id}` | admin | Replace every editable field. |
| PATCH | `/api/v1/admin/products/{product_id}` | admin | Change only the fields sent. |
| PATCH | `/api/v1/admin/products/{product_id}/active` | admin | Show or hide a product. |
| DELETE | `/api/v1/admin/products/{product_id}` | admin | Delete, or soft-delete when past orders contain the product. |
| GET | `/api/v1/admin/categories` | admin | All categories, never cached. |
| POST | `/api/v1/admin/categories` | admin | Create a category; slug generated when empty. |
| GET | `/api/v1/admin/categories/{category_id}` | admin | One category. |
| PATCH | `/api/v1/admin/categories/{category_id}` | admin | Change only the fields sent. |
| DELETE | `/api/v1/admin/categories/{category_id}` | admin | Delete an empty category (409 while live products use it). |
| GET | `/api/v1/admin/settings` | admin | The store settings document (404 until saved once). |
| PUT | `/api/v1/admin/settings` | admin | Save the whole store settings document. |
| POST | `/api/v1/admin/uploads/sign` | admin | Cloudinary signature for a direct browser upload (jpg, png, webp; 5 MB). |
