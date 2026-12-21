# NasserNet API endpoints

Base URL: the backend origin, e.g. `https://api.example.com`. Every API route is under
`/api`; `/health` and `/ready` are at the root.

**Auth**: `public` needs nothing. `admin` needs `Authorization: Bearer <Firebase ID token>`
of a user with the custom claim `admin=true` (missing or invalid token → 401, not an
admin → 403).

**Limits**: every public route shares 120 requests per minute per IP. Placing an order
has its own limit (5 per IP per 10 minutes), and so does submitting a review (3 per IP
per hour). Admin routes, `/health` and `/ready` are not rate limited.

**Errors** always look like `{ "error": { "code", "message", "details" }, "request_id" }`,
including validation errors (422), unknown routes (404) and wrong methods (405).

## System

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` | public | Liveness: always fast, touches no database. Use it for platform health checks. |
| GET | `/ready` | public | Readiness: reads one Firestore document (cached 10 s); 503 if Firestore is unreachable. |
| GET | `/docs`, `/redoc`, `/openapi.json` | public | Swagger UI, ReDoc and the schema. Only when `ENV=development`. |

## Catalog (storefront)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/products` | public | Active products: filters, 6 sorts, title search in ar/fr/en, cursor pages. CDN-cached 60 s. |
| GET | `/api/products/{slug}` | public | One active product with up to 8 related products. |
| GET | `/api/categories` | public | All categories in display order. |
| GET | `/api/categories/{slug}` | public | One category. |
| GET | `/api/settings/public` | public | Store name, WhatsApp, delivery fee, free-delivery threshold, banner, social links (503 until saved once). |

## Orders

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/orders` | public, 5 per 10 min | Place a COD order: server-side prices, stock reserved in one transaction; returns `{ publicCode, total }`. |
| GET | `/api/admin/orders` | admin | List orders newest first: `status`, `from`, `to`, name or phone `search`, cursor pages. |
| GET | `/api/admin/orders/export.csv` | admin | The same filters as a UTF-8 CSV download. |
| GET | `/api/admin/orders/{order_id}` | admin | One order, internal notes included. |
| PATCH | `/api/admin/orders/{order_id}` | admin | Change status or admin notes; cancelling puts the stock back. |
| DELETE | `/api/admin/orders/{order_id}` | admin | Delete an order permanently. |

## Reviews

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/products/{product_id}/reviews` | public | Approved reviews newest first, with average, count and per-star distribution. |
| POST | `/api/products/{product_id}/reviews` | public, 3 per hour | Submit a review (saved as pending); returns a translatable `messageKey`. |
| GET | `/api/admin/reviews` | admin | List reviews by `status` (pending, approved, rejected), cursor pages. |
| PATCH | `/api/admin/reviews/{review_id}` | admin | Approve or reject; updates the product rating in a transaction. |
| DELETE | `/api/admin/reviews/{review_id}` | admin | Delete a review; an approved one leaves the product rating. |

## Analytics

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/events` | public | Up to 20 analytics events (after cookie consent); bots and 30-minute repeats are skipped. |
| GET | `/api/admin/dashboard` | admin | KPIs, daily series, top products, low stock and recommendations for `range=7d\|30d\|90d` (cached 60 s). |

## Admin catalog and settings

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/admin/products` | admin | All products, inactive and soft-deleted included, cursor pages. |
| POST | `/api/admin/products` | admin | Create a product; slug generated from the French title when empty. |
| GET | `/api/admin/products/{product_id}` | admin | One product with internal counters. |
| PUT | `/api/admin/products/{product_id}` | admin | Replace every editable field. |
| PATCH | `/api/admin/products/{product_id}` | admin | Change only the fields sent. |
| PATCH | `/api/admin/products/{product_id}/active` | admin | Show or hide a product. |
| DELETE | `/api/admin/products/{product_id}` | admin | Delete, or soft-delete when past orders contain the product. |
| GET | `/api/admin/categories` | admin | All categories, never cached. |
| POST | `/api/admin/categories` | admin | Create a category; slug generated when empty. |
| GET | `/api/admin/categories/{category_id}` | admin | One category. |
| PATCH | `/api/admin/categories/{category_id}` | admin | Change only the fields sent. |
| DELETE | `/api/admin/categories/{category_id}` | admin | Delete an empty category (409 while live products use it). |
| GET | `/api/admin/settings` | admin | The store settings document (404 until saved once). |
| PUT | `/api/admin/settings` | admin | Save the whole store settings document. |
| POST | `/api/admin/uploads/sign` | admin | Cloudinary signature for a direct browser upload (jpg, png, webp; 5 MB). |
