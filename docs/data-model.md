# NasserNet data model

This document is the source of truth for the Firestore document model. The matching
contracts are:

- Backend: `backend/app/schemas/` (Pydantic v2 models, re-exported from `app.schemas`)
- Frontend: `frontend/src/lib/types.ts` (TypeScript types)

Both use the same field names, nullability, literal unions, and constraints. Keep all
three in sync whenever a field changes.

## Conventions

- **Firestore field names / API JSON** use `camelCase`. Pydantic models use `snake_case`
  Python attributes with a `to_camel` alias generator; `model_dump()` and
  `model_dump_json()` serialize camelCase by default (`serialize_by_alias=True`).
- **`id`**: Each document's Firestore document ID is exposed as `id` in API responses
  and schemas. Do not store a duplicate `id` field inside the Firestore document body;
  repositories map `snapshot.id` into the schema. The single `settings` document has a
  fixed path and no `id` field.
- **Timestamps**: Stored as Firestore `Timestamp` values in UTC. API JSON uses ISO-8601
  UTC strings (`datetime` in Pydantic, `string` in TypeScript). `createdAt` /
  `updatedAt` are set by the backend, never by clients.
- **Money**: integer MAD (whole dirhams, no decimals, no floats). Subtotals and totals
  are also integer MAD.
- **Localized text**: every `LocalizedText` object has exactly `ar`, `fr`, and `en`
  string keys.
- **Slugs**: lowercase ASCII letters/digits separated by single hyphens
  (`^[a-z0-9]+(?:-[a-z0-9]+)*$`), unique within their collection (enforced by backend).
- **Schema behavior**: Pydantic models reject unknown fields (`extra="forbid"`) and
  validate ranges; TypeScript types mirror the same shapes and document the same
  constraints in comments.
- **Language codes**: `ar` (Arabic), `fr` (French), `en` (English).

## Collections at a glance

| Collection | Document path | Document ID | Browser access (Firestore rules) |
| --- | --- | --- | --- |
| `products` | `products/{id}` | Auto-generated | No direct access; storefront reads via FastAPI |
| `categories` | `categories/{id}` | Auto-generated | No direct access; storefront reads via FastAPI |
| `orders` | `orders/{id}` | Auto-generated | No direct access; FastAPI only |
| `reviews` | `reviews/{id}` | Auto-generated | No direct access; storefront reads via FastAPI |
| `events` | `events/{id}` | Auto-generated | No direct access; FastAPI only |
| `settings` | `settings/store` | Fixed: `store` | No direct access; storefront/admin read via FastAPI |
| `counters` | `counters/orders-{year}` | Fixed per year | No direct access; FastAPI only |
| `orderLocks` | `orderLocks/{sha256}` | Hash of phone + items | No direct access; FastAPI only |
| `blacklist` | `blacklist/{digits}` | Phone without `+` | No direct access; FastAPI only |
| `dailyStats` | `dailyStats/{YYYY-MM-DD}` | UTC day | No direct access; FastAPI only |
| `eventDedupe` | `eventDedupe/{sha256}` | Hash of session + product + type | No direct access; FastAPI only |

All writes go through the FastAPI backend (Firebase Admin SDK bypasses Firestore rules).
The rules refuse every direct client read and write; all data is served by FastAPI.

## `products/{id}`

Catalog product. `id` is the Firestore document ID; the Pydantic/TS `id` field is populated
from it.

| Field | Type | Required / default | Notes |
| --- | --- | --- | --- |
| `id` | string | Required in schema | Firestore document ID (not duplicated in document body) |
| `slug` | string | Required | Unique URL slug matching `SLUG_PATTERN` |
| `title` | `LocalizedText` | Required | `{ ar, fr, en }` |
| `description` | `LocalizedText` | Required | `{ ar, fr, en }` |
| `categoryId` | string | Required | References `categories/{id}` |
| `images` | string[] | Required | Ordered Cloudinary URLs |
| `priceBefore` | integer | Required, `>= 0` | Original price in MAD |
| `priceAfter` | integer | Required, `>= 0` | Current selling price in MAD; must be `<= priceBefore` |
| `discountPercent` | integer | Required, `0..100` | Computed by backend; stored denormalized |
| `stock` | integer | Required, `>= 0` | Units available |
| `variants` | `ProductVariant[]` | Default `[]` | Optional size/color options; array stored empty if none |
| `isActive` | boolean | Required | Whether visible in the storefront |
| `isFeatured` | boolean | Required | Whether shown in featured sections |
| `views` | integer | Required, `>= 0` | Denormalized product-view count |
| `clicks` | integer | Required, `>= 0` | Denormalized product-click count |
| `soldCount` | integer | Required, `>= 0` | Denormalized delivered/sold units count |
| `ratingAvg` | number (float) | Required, `0..5` | Average approved review rating; `0` when no reviews |
| `ratingCount` | integer | Required, `>= 0` | Number of approved reviews included in `ratingAvg` |
| `createdAt` | timestamp | Required | Set on create |
| `updatedAt` | timestamp | Required | Updated on every backend write |

`ProductVariant`:

| Field | Type | Required / default | Notes |
| --- | --- | --- | --- |
| `size` | string \| null | Default `null` | Optional size label |
| `color` | string \| null | Default `null` | Optional color label |

**Computed discount:** the backend computes and writes `discountPercent` on every
product create/update; clients never supply it directly. Formula:

```text
discountPercent = 0                                      if priceBefore == 0
discountPercent = round((priceBefore - priceAfter) * 100 / priceBefore)   otherwise
```

Example API/schema representation:

```json
{
  "id": "prod_8k2mQ1",
  "slug": "wireless-earbuds-pro",
  "title": {
    "ar": "سماعات لاسلكية برو",
    "fr": "Écouteurs sans fil Pro",
    "en": "Wireless Earbuds Pro"
  },
  "description": {
    "ar": "سماعات بلوتوث مع عزل للضوضاء.",
    "fr": "Écouteurs Bluetooth avec réduction de bruit.",
    "en": "Bluetooth earbuds with noise isolation."
  },
  "categoryId": "cat_electronics",
  "images": [
    "https://res.cloudinary.com/demo/image/upload/v1/nassernet/products/earbuds-1.jpg"
  ],
  "priceBefore": 299,
  "priceAfter": 199,
  "discountPercent": 33,
  "stock": 24,
  "variants": [{ "size": null, "color": "Black" }],
  "isActive": true,
  "isFeatured": true,
  "views": 1520,
  "clicks": 240,
  "soldCount": 18,
  "ratingAvg": 4.6,
  "ratingCount": 9,
  "createdAt": "2026-12-16T10:15:00Z",
  "updatedAt": "2026-12-16T10:15:00Z"
}
```

## `categories/{id}`

Storefront catalog category. `id` is the Firestore document ID.

| Field | Type | Required / default | Notes |
| --- | --- | --- | --- |
| `id` | string | Required in schema | Firestore document ID |
| `slug` | string | Required | Unique URL slug |
| `name` | `LocalizedText` | Required | `{ ar, fr, en }` |
| `image` | string | Required | Cloudinary image URL |
| `order` | integer | Required, `>= 0` | Ascending display order |

Example:

```json
{
  "id": "cat_electronics",
  "slug": "electronics",
  "name": {
    "ar": "الإلكترونيات",
    "fr": "Électronique",
    "en": "Electronics"
  },
  "image": "https://res.cloudinary.com/demo/image/upload/v1/nassernet/categories/electronics.jpg",
  "order": 1
}
```

## `orders/{id}`

Cash-on-delivery order. `id` is the Firestore document ID. Orders are immutable in
their item and customer snapshots after placement; only backend-controlled fields such
as `status`, `adminNotes`, and `updatedAt` change afterward.

| Field | Type | Required / default | Notes |
| --- | --- | --- | --- |
| `id` | string | Required in schema | Firestore document ID |
| `publicCode` | string | Required | Unique customer-facing code matching `^NN-\d{4}-\d{6}$`, e.g. `NN-2026-000123` |
| `items` | `OrderItem[]` | Required, at least 1 | Snapshot of ordered lines |
| `customer` | `Customer` | Required | Delivery contact snapshot |
| `subtotal` | integer | Required, `>= 0` | Sum of line totals in MAD |
| `deliveryFee` | integer | Required, `>= 0` | Charged delivery fee in MAD; `0` when free delivery applies |
| `total` | integer | Required, `>= 0` | Must equal `subtotal + deliveryFee` |
| `paymentMethod` | `"cod"` | Default `"cod"` | Cash on Delivery only |
| `status` | `OrderStatus` | Default `"new"` | `new`, `confirmed`, `shipped`, `delivered`, `cancelled`, `no_answer` |
| `adminNotes` | string | Default `""` | Internal notes, never shown to customers |
| `lang` | `Language` | Required | Storefront language used at checkout |
| `createdAt` | timestamp | Required | Order placement time |
| `updatedAt` | timestamp | Required | Updated on every status/notes change |

`OrderItem`:

| Field | Type | Required / default | Notes |
| --- | --- | --- | --- |
| `productId` | string | Required | Reference to `products/{id}` at order time |
| `title` | `LocalizedText` | Required | Snapshot of the product title (all languages) |
| `price` | integer | Required, `>= 0` | Snapshot of unit selling price (`priceAfter`) in MAD |
| `qty` | integer | Required, `>= 1` | Quantity ordered |
| `variant` | `ProductVariant \| null` | Default `null` | Snapshot of selected size/color, or `null` when none chosen |

`Customer`:

| Field | Type | Required / default | Notes |
| --- | --- | --- | --- |
| `fullName` | string | Required | Customer full name |
| `phone` | string | Required | Contact phone number |
| `city` | string | Required | Delivery city |
| `address` | string | Required | Delivery address |
| `notes` | string | Default `""` | Optional delivery note; empty when omitted |

**Order invariants:** `publicCode` is unique (allocated by the backend, for example via a
transactional yearly sequence); `subtotal` equals the sum of `price * qty` over `items`;
`total` equals `subtotal + deliveryFee`; item title/price/variant and customer fields
are snapshots and are not updated when the product later changes. `deliveryFee` is `0`
when `subtotal >= settings.freeDeliveryThreshold` (per the store settings at checkout).

Example:

```json
{
  "id": "ord_9xY2kL",
  "publicCode": "NN-2026-000123",
  "items": [
    {
      "productId": "prod_8k2mQ1",
      "title": {
        "ar": "سماعات لاسلكية برو",
        "fr": "Écouteurs sans fil Pro",
        "en": "Wireless Earbuds Pro"
      },
      "price": 199,
      "qty": 2,
      "variant": { "size": null, "color": "Black" }
    }
  ],
  "customer": {
    "fullName": "Youssef El Amrani",
    "phone": "+212612345678",
    "city": "Casablanca",
    "address": "12 Rue Hassan II, Apt 4",
    "notes": ""
  },
  "subtotal": 398,
  "deliveryFee": 30,
  "total": 428,
  "paymentMethod": "cod",
  "status": "new",
  "adminNotes": "",
  "lang": "fr",
  "createdAt": "2026-12-17T09:30:00Z",
  "updatedAt": "2026-12-17T09:30:00Z"
}
```

## `reviews/{id}`

Product review. `id` is the Firestore document ID. New reviews start as `pending` and
require backend moderation.

| Field | Type | Required / default | Notes |
| --- | --- | --- | --- |
| `id` | string | Required in schema | Firestore document ID |
| `productId` | string | Required | References `products/{id}` |
| `authorName` | string | Required | Public display name |
| `rating` | integer | Required, `1..5` | Star rating |
| `comment` | string | Default `""` | Review body |
| `status` | `ReviewStatus` | Default `"pending"` | `pending`, `approved`, `rejected` |
| `createdAt` | timestamp | Required | Submission time |

Only documents with `status == "approved"` are publicly readable under
`firestore.rules`. Approving/rejecting a review is a backend-only operation; the backend
should also update the product's `ratingAvg` and `ratingCount`.

Example:

```json
{
  "id": "rev_4mN8pQ",
  "productId": "prod_8k2mQ1",
  "authorName": "Salma B.",
  "rating": 5,
  "comment": "Excellent sound quality and fast delivery.",
  "status": "approved",
  "createdAt": "2026-12-17T11:05:00Z"
}
```

## `events/{id}`

Anonymous product/analytics event. `id` is the Firestore document ID.

| Field | Type | Required / default | Notes |
| --- | --- | --- | --- |
| `id` | string | Required in schema | Firestore document ID |
| `type` | `EventType` | Required | `product_view`, `product_click`, `add_to_cart`, `checkout_start`, `order_placed` |
| `productId` | string \| null | Default `null` | Related `products/{id}`; null for events not tied to a single product |
| `sessionId` | string | Required | Anonymous visitor session identifier (no PII) |
| `lang` | `Language` | Required | Storefront language active for the event |
| `createdAt` | timestamp | Required | Event time |

**Consent rule:** events are stored **only when the visitor accepted analytics
cookies**. The frontend must not send analytics calls before consent, and the backend
must reject/ignore event writes without a recorded consent signal. No IP address, email,
phone, or user ID belongs in an event document.

Example:

```json
{
  "id": "evt_7cR2sT",
  "type": "product_view",
  "productId": "prod_8k2mQ1",
  "sessionId": "sess_01JQ8Z3M4K5N6P7Q8R9S0T1V2W",
  "lang": "ar",
  "createdAt": "2026-12-17T12:00:00Z"
}
```

## `settings/store`

Store configuration is a **single document** at the fixed path `settings/store` (doc ID
`store`). It has no `id` field in the schema. The storefront fetches it through FastAPI;
the admin dashboard updates it through FastAPI.

| Field | Type | Required / default | Notes |
| --- | --- | --- | --- |
| `storeName` | string | Required | Display/store name, e.g. `NasserNet` |
| `whatsappNumber` | string | Required | WhatsApp contact number (E.164 format recommended, e.g. `+2126...`) |
| `deliveryFee` | integer | Required, `>= 0` | Standard delivery fee in MAD |
| `freeDeliveryThreshold` | integer | Required, `>= 0` | Order subtotal in MAD at or above which delivery is free |
| `announcementBanner` | `LocalizedText` | Required | Banner text for each of `ar`, `fr`, `en`; empty string hides the banner for that language |
| `socialLinks` | `SocialLinks` | Required | Social profile URLs |
| `business` | `BusinessInfo` | Default: empty texts | Seller identity for the legal pages: `legalName`, `email`, `address`, `ice` (15 digits), `rc`. Public. |

`SocialLinks`:

| Field | Type | Required / default | Notes |
| --- | --- | --- | --- |
| `facebook` | string \| null | Default `null` | Facebook page URL, or null if not configured |
| `instagram` | string \| null | Default `null` | Instagram profile URL, or null |
| `tiktok` | string \| null | Default `null` | TikTok profile URL, or null |
| `youtube` | string \| null | Default `null` | YouTube channel URL, or null |

Example:

```json
{
  "storeName": "NasserNet",
  "whatsappNumber": "+212612345678",
  "deliveryFee": 30,
  "freeDeliveryThreshold": 500,
  "announcementBanner": {
    "ar": "توصيل مجاني للطلبات فوق 500 درهم",
    "fr": "Livraison gratuite dès 500 MAD",
    "en": "Free delivery on orders over 500 MAD"
  },
  "socialLinks": {
    "facebook": "https://facebook.com/nassernet",
    "instagram": "https://instagram.com/nassernet",
    "tiktok": null,
    "youtube": null
  }
}
```

## `counters/orders-{year}`

One document per year, e.g. `counters/orders-2026`, with a single field `last` (integer):
the last order number used that year. Checkout reads and increments it in the same
transaction that creates the order, so `publicCode` values are sequential and unique
(`NN-2026-000001`, `NN-2026-000002`, ...) and restart at 1 each year (UTC).

## `orderLocks/{sha256}`

Duplicate-order guard. The document ID is the SHA-256 of the normalized phone plus the
exact items (product, variant, quantity), so the collection stores no personal data.

| Field | Type | Notes |
| --- | --- | --- |
| `createdAt` | timestamp | When that order was placed |
| `orderId` | string | The order it belongs to |

Checkout refuses an order whose lock is younger than 5 minutes. Old locks are simply
overwritten; a Firestore TTL policy on `createdAt` can delete them automatically.

## `dailyStats/{YYYY-MM-DD}`

Pre-aggregated counters for the admin dashboard, one document per UTC day, so a
dashboard view reads at most 90 small documents. Every write is an atomic
`Increment` merged into the document (it never needs a read):

| Field | Type | Written by |
| --- | --- | --- |
| `date` | string | Every writer |
| `statusCounts` | map status → int | Orders: placement (+1 `new`), status change (−1 old, +1 new), deletion (−1) |
| `revenue` | integer MAD | Orders: + total at placement, − total when cancelled or deleted |
| `sold` | map productId → units | Orders: + qty at placement, − qty when cancelled or deleted |
| `cities` / `cityNames` | map city slug → status counts / display name | Orders, as `statusCounts` |
| `views`, `clicks` | map productId → int | `POST /events` |
| `viewSessions` | integer | `POST /events`: sessions with at least one product view that day |

An order always counts on the day it was placed; later changes adjust that day.
Orders created before this collection existed are not included.

## `eventDedupe/{sha256}`

`{ at, expiresAt }`. The ID hashes session ID, product ID and event type, so the
same event is counted once per 30 minutes; a second marker per session and day feeds
`viewSessions`. No personal data.

## Retention (TTL policies)

`events.expiresAt` is `createdAt + 90 days` and `eventDedupe.expiresAt` a few minutes
to two days ahead. Enable Firestore TTL on both once per project:

```powershell
gcloud firestore fields ttls update expiresAt --collection-group=events --enable-ttl
gcloud firestore fields ttls update expiresAt --collection-group=eventDedupe --enable-ttl
gcloud firestore fields ttls update expiresAt --collection-group=orderLocks --enable-ttl
```

TTL deletion runs in the background, usually within a day of expiry.

## Relationships and denormalization

- `products.categoryId` → `categories/{id}`.
- `reviews.productId` → `products/{id}`.
- `orders.items[].productId` and `events.productId` → `products/{id}` (snapshots/history;
  no foreign-key constraint if a product is later deleted/deactivated).
- Denormalized counters on `products`: `views` and `clicks` are incremented when the
  corresponding events are recorded; `soldCount` increments when an order is
  placed (with the `stock` decrement, in the same transaction) and is given back when the
  order is cancelled; `ratingAvg`/`ratingCount`
  are recalculated, with the per-star `ratingCounts` map, in the same transaction as
  any review moderation that changes the set of approved reviews.
- `orders` stores full `LocalizedText` title, price, and variant snapshots so historical
  orders render correctly even if the product changes or is removed.
- `settings` is independent; delivery-fee calculations read `settings/store` plus the
  selected products at checkout.

## Firestore indexes

Single-field queries (`slug ==`, `publicCode ==`, `orderBy("order")`, a single
`orderBy("createdAt")`, etc.) use Firestore's automatic single-field indexes. The
composite indexes in root `firestore.indexes.json` cover the multi-condition dashboard
and storefront queries below.

| Collection | Composite fields (in order) | Query enabled |
| --- | --- | --- |
| `products` | `isActive` ASC, `createdAt` DESC | Active catalog newest first (also `isActive == false` admin filter) |
| `products` | `isActive` ASC, `categoryId` ASC, `createdAt` DESC | Category page: active products in a category, newest first |
| `products` | `isActive` ASC, `isFeatured` ASC, `createdAt` DESC | Homepage featured active products, newest first |
| `products` | `isActive` ASC, `priceAfter` ASC | Active catalog sorted by price (ASC; reverse scan for DESC) |
| `products` | `isActive` ASC, `soldCount` DESC | Active best sellers |
| `products` | `isActive` ASC, `categoryId` ASC, `priceAfter` ASC | Category page sorted by price |
| `products` | `categoryId` ASC, `createdAt` DESC | Admin products filtered by category, newest first |
| `orders` | `status` ASC, `createdAt` DESC | Admin order queue filtered by status, newest first |
| `reviews` | `productId` ASC, `status` ASC, `createdAt` DESC | Approved reviews for one product, newest first |
| `reviews` | `status` ASC, `createdAt` DESC | Moderation queue / all reviews by status, newest first |
| `events` | `type` ASC, `createdAt` DESC | Dashboard analytics by event type over a date range |
| `events` | `productId` ASC, `type` ASC, `createdAt` DESC | Per-product analytics by event type over a date range |
| `events` | `productId` ASC, `createdAt` DESC | All events for one product over a date range |

`categories` needs no composite index (`order` is a single-field sort).
`settings` is a direct document read (`settings/store`) and needs no index.

Deploy indexes with the Firebase CLI once `firebase.json` points to
`firestore.indexes.json`:

```powershell
firebase deploy --only firestore:indexes
```

Index builds run asynchronously in Firebase; Firestore may also return a console link
if a new query needs an index that is not listed here.

## Fields added in December 2026

All have defaults, so documents stored before then still load.

| Document | Field | Type | Notes |
| --- | --- | --- | --- |
| product | `quantityOffers` | `{qty, price}[]` | At most 3, `qty` 2 to 10, `price` is the total for `qty` units. The server applies them at checkout. |
| product | `boughtTogether` | `string[]` | At most 3 product IDs shown as a bundle. |
| order | `items[].lineTotal` | integer MAD | Line price with offers. Missing means `price * qty`. |
| order | `callAttempts`, `lastCallAt`, `nextCallAt` | integer, timestamps | Confirmation calls logged by the admin. |
| order | `attribution` | object or null | `source`, `medium`, `campaign`, `content`, `landingPath`; sent only with analytics consent. |
| orderLocks | `expiresAt` | timestamp | One day after the order, for the TTL policy. |

Order statuses `cancelled` and `returned` are final: the items go back in stock and the order
leaves revenue and units sold.

### `blacklist/{digits}`

`phone` (`+212...`), `reason`, `createdAt`. Orders from a listed number are accepted and flagged.
