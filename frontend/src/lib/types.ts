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
  views: number
  clicks: number
  soldCount: number
  ratingAvg: number
  ratingCount: number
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

export type OrderStatus = 'new' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled' | 'no_answer'

/** Immutable snapshot of one ordered product line. */
export interface OrderItem {
  productId: string
  /** Product title snapshot at order time. */
  title: LocalizedText
  /** Unit price snapshot in integer MAD. */
  price: number
  qty: number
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
  createdAt: string
  updatedAt: string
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
  status: ReviewStatus
  createdAt: string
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
  slug: string
  title: LocalizedText
  description: LocalizedText
  categoryId: string
  images?: string[]
  priceBefore: number
  priceAfter: number
  stock: number
  variants?: ProductVariant[]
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
