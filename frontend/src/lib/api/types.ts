import type {
  Attribution,
  BlacklistEntry,
  CallLogInput,
  Category,
  CategoryCreate,
  CategoryUpdate,
  DashboardInsights,
  DashboardRange,
  Order,
  OrderItem,
  OrderStatus,
  Customer,
  Product,
  ProductCreate,
  ProductSort,
  ProductUpdate,
  Review,
  ReviewCreate,
  ReviewStatus,
  Settings,
  TrackedOrder,
} from '@/lib/types'

export interface ProductQuery {
  category?: string
  q?: string
  sort?: ProductSort
  /** Products marked "featured" in the admin come before the others. */
  featuredFirst?: boolean
  minPrice?: number
  maxPrice?: number
  onSale?: boolean
  inStock?: boolean
  minRating?: number
  page?: number
  pageSize?: number
}

export interface ProductPage {
  items: Product[]
  total: number
  page: number
  pageCount: number
  /** Price range of every product that matches the non-price filters. */
  priceRange: [number, number]
}

/** `POST /orders` answers only this: the backend never returns internal IDs. */
export type PlacedOrder = Pick<Order, 'publicCode' | 'total'>

export interface PlaceOrderInput {
  items: Pick<OrderItem, 'productId' | 'qty' | 'variant'>[]
  customer: Customer
  lang: Order['lang']
  /** Ad source of the visit; null without analytics consent. */
  attribution: Attribution | null
  /** Anonymous analytics session, sent only with analytics consent. */
  sessionId?: string | null
  /** Honeypot: a hidden field people never fill in. */
  website?: string
}

export interface AdminNotification {
  id: string
  kind: 'order' | 'review' | 'stock'
  refId: string
  title: string
  createdAt: string
  read: boolean
}

/** `GET /admin/orders/summary?since=`: orders placed after `since`. */
export interface NewOrdersSummary {
  count: number
  latest: {
    id: string
    publicCode: string
    customerName: string
    total: number
    createdAt: string
  }[]
  /** Send back as the next `since`. */
  serverTime: string
}

export interface OrderFilters {
  status?: OrderStatus | 'all'
  search?: string
}

/**
 * Which optional features the data layer serves. The mock implements all of
 * them; the backend does not serve every one yet, and the UI hides what is off.
 */
export interface ApiFeatures {
  /** `POST /orders/track` (order tracking for shoppers). */
  trackOrder: boolean
  /** `POST /contact` (contact form). */
  contactForm: boolean
  /** Review photos and the verified-buyer phone check. */
  reviewPhotos: boolean
  /** Phone blacklist in the admin. */
  blacklist: boolean
  /** Quantity offers and bought-together pairs on products. */
  productExtras: boolean
  /** Call attempts and next-call dates stored on orders. */
  callLog: boolean
}

/** One upload's progress, 0 to 1. */
export type UploadProgress = (fraction: number) => void

/**
 * Every call the UI makes. The real HTTP client (./client.ts) and the dev-only
 * mock layer implement it. Admin sign-in is not part of it: see lib/auth.
 */
export interface Api {
  features: ApiFeatures
  getSettings(): Promise<Settings>
  getCategories(): Promise<Category[]>
  getProducts(query: ProductQuery): Promise<ProductPage>
  getProduct(slug: string): Promise<Product>
  getProductsByIds(ids: string[]): Promise<Product[]>
  getRelated(product: Product, limit?: number): Promise<Product[]>
  getReviews(productId: string): Promise<Review[]>
  /** The review waits for moderation; nothing is returned. */
  submitReview(input: ReviewCreate): Promise<void>
  uploadReviewPhoto(file: File): Promise<string>
  searchSuggestions(q: string): Promise<{ products: Product[]; categories: Category[] }>
  placeOrder(input: PlaceOrderInput): Promise<PlacedOrder>
  trackOrder(code: string, phone: string): Promise<TrackedOrder>
  sendContact(input: { name: string; phone: string; message: string }): Promise<void>

  admin: {
    /** Views, conversion, low stock and recommendations over the range. */
    dashboard(range: DashboardRange): Promise<DashboardInsights>
    orders(q: OrderFilters): Promise<Order[]>
    /** CSV of the orders matching the filters (UTF-8 with BOM). */
    exportOrders(q: OrderFilters): Promise<Blob>
    /** Orders placed after `since` (ISO time), polled for notifications. */
    newOrders(since: string): Promise<NewOrdersSummary>
    updateOrder(id: string, patch: Partial<Pick<Order, 'status' | 'adminNotes'>>): Promise<Order>
    logCall(id: string, input: CallLogInput): Promise<Order>
    blacklist(): Promise<BlacklistEntry[]>
    addToBlacklist(input: { phone: string; reason: string }): Promise<BlacklistEntry>
    removeFromBlacklist(id: string): Promise<void>
    products(q: { search?: string; categoryId?: string }): Promise<Product[]>
    product(id: string): Promise<Product>
    createProduct(body: ProductCreate): Promise<Product>
    updateProduct(id: string, body: ProductUpdate): Promise<Product>
    deleteProduct(id: string): Promise<void>
    /** The saved list, never a cached copy. */
    categories(): Promise<Category[]>
    uploadImage(file: File, onProgress?: UploadProgress): Promise<string>
    createCategory(body: CategoryCreate): Promise<Category>
    updateCategory(id: string, body: CategoryUpdate): Promise<Category>
    deleteCategory(id: string): Promise<void>
    reviews(status?: ReviewStatus | 'all'): Promise<(Review & { product?: Product })[]>
    setReviewStatus(id: string, status: ReviewStatus): Promise<void>
    /** The saved store settings; the defaults until they are saved once. */
    settings(): Promise<Settings>
    updateSettings(body: Settings): Promise<Settings>
  }
}

/** Broad category, used for the error state and generic handling. */
export type ApiErrorCode = 'not_found' | 'invalid' | 'unauthorized' | 'unavailable'

/**
 * The specific reason, from the backend's `error.code` or the transport. Each
 * one has a translated message under `errors.reason.*` (see ./errors.ts).
 */
export type ApiErrorReason =
  | 'out_of_stock'
  | 'duplicate_order'
  | 'product_unavailable'
  | 'invalid_phone'
  | 'validation'
  | 'too_many_requests'
  | 'not_found'
  | 'unauthorized'
  | 'forbidden'
  | 'conflict'
  | 'server_unavailable'
  | 'network'
  | 'timeout'
  | 'not_supported'
  | 'unknown'

const DEFAULT_REASON: Record<ApiErrorCode, ApiErrorReason> = {
  not_found: 'not_found',
  invalid: 'validation',
  unauthorized: 'unauthorized',
  unavailable: 'server_unavailable',
}

export class ApiError extends Error {
  readonly code: ApiErrorCode
  readonly reason: ApiErrorReason
  /** HTTP status, when the server answered. */
  readonly status?: number
  /** The backend's `error.details`, e.g. which product ran out. */
  readonly details?: unknown

  constructor(
    code: ApiErrorCode,
    message?: string,
    extra: { reason?: ApiErrorReason; status?: number; details?: unknown } = {},
  ) {
    super(message ?? code)
    this.name = 'ApiError'
    this.code = code
    this.reason = extra.reason ?? DEFAULT_REASON[code]
    this.status = extra.status
    this.details = extra.details
  }
}
