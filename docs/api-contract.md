# Frontend API contract

The frontend calls the FastAPI backend at `VITE_API_URL` (the backend URL ending in `/api/v1`) through `frontend/src/lib/api/client.ts`. Paths below are relative to it.
JSON is camelCase, the same as the backend's `ApiModel`. Money is integer MAD and dates are ISO 8601 UTC.
Errors use the backend's envelope: `{ "error": { "code", "message", "details" }, "request_id" }`.

**Status** says whether the backend serves the route today:

- **live**: implemented on `frontend-v2`.
- **needed**: the frontend already calls it, and the screen shows an error state until the backend adds it.

A route FastAPI doesn't know answers a bare `404 Not Found`. The client treats that as "not implemented yet" (`unavailable`), not as a missing record.

The mock layer (`npm run dev:mock`) implements every route in the browser. Builds never include it.

## Storefront (public)

| Call                                                                 | Route                               | Status | Notes                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------- | ----------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getCategories`                                                      | `GET /categories`                   | live   |                                                                                                                                                                                                                                                                                                                             |
| `getProducts`, `getProductsByIds`, `getRelated`, `searchSuggestions` | `GET /products?limit=100&cursor=`   | live   | The client reads every page once and caches them for 60 s. The backend also filters, sorts and searches server-side: see `backend/README.md`. Responses omit `views` and `clicks`.                                                                                                                                          |
| `getProduct`                                                         | `GET /products/{slug}`              | live   | Also returns `related` (up to 8 active products, same category first).                                                                                                                                                                                                                                                      |
| `getSettings`                                                        | `GET /settings/public`              | live   | Answers 503 until `settings/store` exists; then the defaults in `client.ts` apply: delivery 35 MAD, free delivery from 499 MAD, WhatsApp from `VITE_WHATSAPP_NUMBER`.                                                                                                                                                       |
| `getReviews`                                                         | `GET /products/{productId}/reviews` | needed | Approved reviews only, newest first.                                                                                                                                                                                                                                                                                        |
| `submitReview`                                                       | `POST /reviews`                     | needed | Body: `ReviewCreate`. The review starts as `pending`. Set `verifiedBuyer` when the phone has a `delivered` order containing `productId`. Never return the phone.                                                                                                                                                            |
| `uploadReviewPhoto`                                                  | `POST /reviews/photos`              | needed | multipart `file` (JPG, PNG or WebP, 5 MB or less). Returns `{ "url" }`. Rate-limit it.                                                                                                                                                                                                                                      |
| `placeOrder`                                                         | `POST /orders`                      | live   | Body: `{ items: [{ productId, qty, variant }], customer, lang, website }` (`website` is a honeypot; `attribution` is accepted and ignored for now). Prices are recomputed server-side. Returns only `{ publicCode, total }`; the success page builds its receipt from the cart. Same phone + same items within 5 min → 409. |
| `trackOrder`                                                         | `POST /orders/track`                | needed | Body `{ code, phone }`. It is a POST so the phone number stays out of URLs and logs.                                                                                                                                                                                                                                        |
| `sendContact`                                                        | `POST /contact`                     | needed |                                                                                                                                                                                                                                                                                                                             |

## Admin (Firebase ID token with claim `admin: true`)

The client sends `Authorization: Bearer <Firebase ID token>`. The backend's `require_admin` already checks it.

| Call                                                         | Route                                                        | Status | Notes                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `login`, `logout`, `session`                                 | Firebase Auth (browser)                                      | live   | Needs the `VITE_FIREBASE_*` variables. An account without the `admin` claim is refused.                                                                                                                                                                               |
| `products`                                                   | `GET /admin/products?categoryId=&limit=&cursor=`             | live   | Search runs in the browser.                                                                                                                                                                                                                                           |
| `product`, `createProduct`, `updateProduct`, `deleteProduct` | `/admin/products[/{id}]`                                     | live   | `quantityOffers` and `boughtTogether` are sent only once they are used, see below. Also `PUT /admin/products/{id}` and `PATCH /admin/products/{id}/active`. DELETE returns `{ id, softDeleted }`.                                                                     |
| `createCategory`, `updateCategory`, `deleteCategory`         | `/admin/categories[/{id}]`                                   | live   |                                                                                                                                                                                                                                                                       |
| `orders`                                                     | `GET /admin/orders?status=&from=&to=&search=&limit=&cursor=` | live   | Cursor pages of `Order`; the client walks every page, then the dashboard, COD analytics, call queue, duplicate flags and phone history are computed from that list in the browser (`src/lib/codStats.ts`). CSV: `GET /admin/orders/export.csv` with the same filters. |
| `updateOrder`                                                | `PATCH /admin/orders/{id}`                                   | live   | Body: `{ status?, adminNotes? }`. `cancelled` puts the stock back; a cancelled order cannot be reopened (409). Also `GET` and `DELETE /admin/orders/{id}`.                                                                                                            |
| `logCall`                                                    | `POST /admin/orders/{id}/calls`                              | needed | Body: `{ outcome: confirmed\|no_answer\|postponed\|cancelled, nextCallAt?, note? }`. Increment `callAttempts`, set `lastCallAt`, set `status = outcome`, and set `nextCallAt` (only for no_answer and postponed). Append `note` to `adminNotes`. Returns the order.   |
| `blacklist`                                                  | `GET /admin/blacklist`                                       | needed | `BlacklistEntry[]`                                                                                                                                                                                                                                                    |
| `addToBlacklist`                                             | `POST /admin/blacklist`                                      | needed | Body: `{ phone, reason }`. Normalize the phone to `06…`/`07…`. Return 409 `already_blacklisted` for a duplicate.                                                                                                                                                      |
| `removeFromBlacklist`                                        | `DELETE /admin/blacklist/{id}`                               | needed | 204                                                                                                                                                                                                                                                                   |
| `reviews`                                                    | `GET /admin/reviews?status=`                                 | needed | Each review with `product` embedded.                                                                                                                                                                                                                                  |
| `setReviewStatus`                                            | `PATCH /admin/reviews/{id}`                                  | needed | Body: `{ status }`. Update `ratingAvg` and `ratingCount` on approve.                                                                                                                                                                                                  |
| `uploadImage`                                                | `POST /admin/uploads/sign`, then Cloudinary                  | live   | The client gets a signature, then uploads the file straight to Cloudinary (jpg, png or webp, 5 MB or less) and keeps `secure_url`.                                                                                                                                    |
| `updateSettings`                                             | `PUT /admin/settings`                                        | live   | Body: `Settings`. `GET /admin/settings` reads it back.                                                                                                                                                                                                                |

## New fields the backend schemas need

The frontend types in `frontend/src/lib/types.ts` already have these, all optional.

- **Product** (and `ProductCreate` / `ProductUpdate`):
  - `quantityOffers: { qty, price }[]`: the total price for `qty` units, with `qty` of 2 or more and `price` below `qty × priceAfter`.
  - `boughtTogether: string[]`: product IDs.
  - The backend models use `extra="forbid"`, so the admin form leaves these fields out until a product uses them. Saving products keeps working until then.
- **OrderStatus**: add `postponed`, `out_for_delivery` and `returned` (returned covers refused parcels).
- **Order**:
  - `callAttempts: int`
  - `lastCallAt: datetime | null`
  - `nextCallAt: datetime | null`
  - `attribution: { source, medium, campaign, content, landingPath } | null`
- **OrderItem**: `lineTotal: int`, the line price with any quantity offer applied.
- **Review**: `photos: string[]`, `verifiedBuyer: bool`.
- **BlacklistEntry**: `{ id, phone, reason, createdAt }`.

## Metric definitions (`src/lib/codStats.ts`)

- **Confirmation rate**: orders that reached confirmed or later ÷ (those + cancelled). Orders still waiting for a call are excluded.
- **Delivery rate**: delivered ÷ (delivered + returned).
- **Refusal rate**: returned ÷ (delivered + returned), shown by city, by product and by ad source.
- **Collected revenue**: the sum of `total` over delivered orders.
- **Ad source**: `attribution.source` and `attribution.campaign`. These come from the visit's `utm_*` tags, or from `fbclid`, `ttclid` or `gclid`. The last tagged visit wins, kept for 30 days on the device.
