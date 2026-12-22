/**
 * Shared NasserNet domain types.
 *
 * Field names and shapes mirror the Pydantic schemas in `backend/app/schemas`
 * and the Firestore model documented in `docs/data-model.md`.
 * - IDs are Firestore document IDs.
 * - Money values are integer MAD (no decimals).
 * - Timestamps are ISO-8601 UTC strings in API JSON (Firestore `Timestamp` in storage).
 */

export type Language = 'ar' | 'fr' | 'en'

export interface LocalizedText {
  ar: string
  fr: string
  en: string
}

/** One selectable size/color combination; either dimension may be null. */
export interface ProductVariant {
  size: string | null
  color: string | null
}

/** "Buy N for X": the total price in integer MAD for `qty` units. */
export interface QuantityOffer {
  qty: number
  price: number
}

export interface Product {
  id: string
  /** Unique lowercase URL slug. */
  slug: string
  title: LocalizedText
  description: LocalizedText
  /** Reference to categories/{id}. */
  categoryId: string
  /** Ordered Cloudinary image URLs. */
  images: string[]
  /** Original price in integer MAD. */
  priceBefore: number
  /** Current selling price in integer MAD. */
  priceAfter: number
  /** Computed by the backend from priceBefore and priceAfter (0-100). */
  discountPercent: number
  stock: number
  /** Optional size/color variants; empty when the product has none. */
  variants: ProductVariant[]
  isActive: boolean
  isFeatured: boolean
  /** Internal counters: only admin responses carry them. */
  views?: number
  clicks?: number
  soldCount: number
  ratingAvg: number
  ratingCount: number
  /** Quantity tiers shown on the product page; empty or absent when none. */
  quantityOffers?: QuantityOffer[]
  /** Product IDs the admin pairs with this one ("Frequently bought together"). */
  boughtTogether?: string[]
  createdAt: string
  updatedAt: string
}

export interface Category {
  id: string
  /** Unique lowercase URL slug. */
  slug: string
  name: LocalizedText
  /** Cloudinary image URL. */
  image: string
  /** Ascending storefront display order. */
  order: number
}

export type PaymentMethod = 'cod'

export type OrderStatus =
  | 'new'
  | 'no_answer'
  | 'postponed'
  | 'confirmed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'returned'
  | 'cancelled'

/** Ad attribution captured from utm_* parameters when the visitor landed. */
export interface Attribution {
  source: string | null
  medium: string | null
  campaign: string | null
  content: string | null
  /** Path of the first page of the visit, e.g. /lp/kaftan-zellige. */
  landingPath: string | null
}

/** Immutable snapshot of one ordered product line. */
export interface OrderItem {
  productId: string
  /** Product title snapshot at order time. */
  title: LocalizedText
  /** Unit price snapshot in integer MAD. */
  price: number
  qty: number
  /** Line price with any quantity offer applied; absent means price x qty. */
  lineTotal?: number
  /** Selected size/color snapshot, or null when no variant was chosen. */
  variant: ProductVariant | null
}

/** Delivery details captured with the order. */
export interface Customer {
  fullName: string
  phone: string
  city: string
  address: string
  notes: string
}

export interface Order {
  id: string
  /** Customer-facing unique code, e.g. NN-2026-000123. */
  publicCode: string
  items: OrderItem[]
  customer: Customer
  subtotal: number
  deliveryFee: number
  total: number
  paymentMethod: PaymentMethod
  status: OrderStatus
  adminNotes: string
  /** Storefront language used when the order was placed. */
  lang: Language
  /** Confirmation calls made so far. */
  callAttempts?: number
  lastCallAt?: string | null
  /** When the next confirmation call is due (no answer or postponed). */
  nextCallAt?: string | null
  attribution?: Attribution | null
  createdAt: string
  updatedAt: string
}

/** Result of one confirmation call, logged from the call queue. */
export type CallOutcome = 'confirmed' | 'no_answer' | 'postponed' | 'cancelled'

export interface CallLogInput {
  outcome: CallOutcome
  /** Required for no_answer and postponed: when to call again. */
  nextCallAt?: string | null
  note?: string
}

/** `POST /orders/track`: what a shopper sees, without any personal data. */
export type TrackedOrder = Pick<
  Order,
  'publicCode' | 'status' | 'items' | 'subtotal' | 'deliveryFee' | 'total' | 'createdAt'
>

/** One product and a count, in the dashboard lists. */
export interface ProductMetric {
  productId: string
  /** null when the product no longer exists. */
  title: LocalizedText | null
  value: number
}

/** Something the admin should look at, found by the backend's rules. */
export interface Recommendation {
  type: string
  /** null for rules about a city. */
  productId: string | null
  /** Translation key under `admin.`, e.g. `dashboard.recommendations.restockNow`. */
  messageKey: string
  params: Record<string, string | number>
  severity: 'high' | 'medium' | 'low'
}

/** `GET /admin/dashboard`: figures the orders list alone cannot give. */
export interface DashboardInsights {
  kpis: {
    orders: number
    revenue: number
    averageOrderValue: number
    newOrdersWaiting: number
    /** Orders / sessions with a product view, 0 to 1. */
    conversionRate: number
    cancellationRate: number
    /** Only visitors who accepted analytics cookies are counted. */
    sessionsWithViews: number
  }
  mostViewed: ProductMetric[]
  lowStock: { productId: string; title: LocalizedText; stock: number }[]
  recommendations: Recommendation[]
}

export type DashboardRange = '7d' | '30d' | '90d'

/** A phone number whose orders are blocked or flagged. */
export interface BlacklistEntry {
  id: string
  /** Normalized Moroccan mobile number, e.g. 0612345678. */
  phone: string
  reason: string
  createdAt: string
}

export type ReviewStatus = 'pending' | 'approved' | 'rejected'

/** Product review; only approved reviews are public. */
export interface Review {
  id: string
  /** Reference to products/{id}. */
  productId: string
  authorName: string
  /** Integer from 1 to 5. */
  rating: number
  comment: string
  /** Customer photo URLs. */
  photos?: string[]
  /** Set by the backend when the phone has a delivered order containing this product. */
  verifiedBuyer?: boolean
  status: ReviewStatus
  createdAt: string
}

/**
 * Body of `POST /products/{productId}/reviews`. Reviews start as pending until
 * an admin approves them.
 */
export interface ReviewCreate {
  productId: string
  authorName: string
  rating: number
  comment: string
  /** Only where the data layer supports review photos (`api.features.reviewPhotos`). */
  photos?: string[]
  /** Used only to check for a delivered order (verified buyer); never shown. */
  phone?: string
  /** Honeypot: a hidden field people never fill in. */
  website?: string
}

export type EventType =
  'product_view' | 'product_click' | 'add_to_cart' | 'checkout_start' | 'order_placed'

/** Analytics event; stored only after the visitor accepts analytics cookies. */
export interface Event {
  id: string
  type: EventType
  /** Related products/{id}, or null for events not tied to one product. */
  productId: string | null
  /** Anonymous visitor session ID. */
  sessionId: string
  lang: Language
  createdAt: string
}

/** Social profile URLs; null when a network is not configured. */
export interface SocialLinks {
  facebook: string | null
  instagram: string | null
  tiktok: string | null
  youtube: string | null
}

/** Who sells, for the contact and legal pages; empty text hides a line. */
export interface BusinessInfo {
  legalName: string
  email: string
  address: string
  /** Identifiant commun de l'entreprise, 15 digits. */
  ice: string
  /** Trade register number and city. */
  rc: string
}

/** Store settings stored in the single document `settings/store`. */
export interface Settings {
  storeName: string
  whatsappNumber: string
  /** Standard delivery fee in integer MAD. */
  deliveryFee: number
  /** Order subtotal in integer MAD at or above which delivery is free. */
  freeDeliveryThreshold: number
  /** Announcement banner text per language; empty strings hide the banner. */
  announcementBanner: LocalizedText
  socialLinks: SocialLinks
  business: BusinessInfo
}

// ---------------------------------------------------------------------------
// Catalog API request/response shapes (mirror backend/app/schemas)
// ---------------------------------------------------------------------------

/** One page of a cursor-paginated list. Send `nextCursor` back as `cursor`. */
export interface Page<T> {
  items: T[]
  nextCursor: string | null
}

/** `sort` query parameter of `GET /products`. */
export type ProductSort = 'newest' | 'price_asc' | 'price_desc' | 'best_selling'

/**
 * Body of `POST /admin/products`. The backend sets `id`, `discountPercent`, the
 * counters and the timestamps. `priceAfter` must be <= `priceBefore`.
 */
export interface ProductCreate {
  /** Empty: the backend generates one from the French title. */
  slug: string
  title: LocalizedText
  description: LocalizedText
  categoryId: string
  images?: string[]
  priceBefore: number
  priceAfter: number
  stock: number
  variants?: ProductVariant[]
  quantityOffers?: QuantityOffer[]
  boughtTogether?: string[]
  /** Defaults to true. */
  isActive?: boolean
  /** Defaults to false. */
  isFeatured?: boolean
}

/** Body of `PATCH /admin/products/{id}`: send only the fields to change, never null. */
export type ProductUpdate = Partial<ProductCreate>

/** Body of `POST /admin/categories`. */
export interface CategoryCreate {
  slug: string
  name: LocalizedText
  image: string
  order: number
}

/** Body of `PATCH /admin/categories/{id}`: send only the fields to change, never null. */
export type CategoryUpdate = Partial<CategoryCreate>
