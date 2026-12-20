import type {
  Category,
  CategoryCreate,
  CategoryUpdate,
  Order,
  OrderItem,
  OrderStatus,
  Customer,
  Product,
  ProductCreate,
  ProductSort,
  ProductUpdate,
  Review,
  ReviewStatus,
  Settings,
} from '@/lib/types'

export interface ProductQuery {
  category?: string
  q?: string
  sort?: ProductSort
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

export interface PlaceOrderInput {
  items: Pick<OrderItem, 'productId' | 'qty' | 'variant'>[]
  customer: Customer
  lang: Order['lang']
}

export interface DashboardStats {
  revenue: number
  orders: number
  newOrders: number
  conversionRate: number
  avgBasket: number
  daily: { date: string; orders: number; revenue: number }[]
  topProducts: { product: Product; sold: number }[]
  byStatus: Record<OrderStatus, number>
}

export interface AdminNotification {
  id: string
  kind: 'order' | 'review' | 'stock'
  refId: string
  title: string
  createdAt: string
  read: boolean
}

/** Every call the UI makes. The mock layer and the real API client implement it. */
export interface Api {
  getSettings(): Promise<Settings>
  getCategories(): Promise<Category[]>
  getProducts(query: ProductQuery): Promise<ProductPage>
  getProduct(slug: string): Promise<Product>
  getProductsByIds(ids: string[]): Promise<Product[]>
  getRelated(product: Product, limit?: number): Promise<Product[]>
  getReviews(productId: string): Promise<Review[]>
  searchSuggestions(q: string): Promise<{ products: Product[]; categories: Category[] }>
  placeOrder(input: PlaceOrderInput): Promise<Order>
  trackOrder(code: string, phone: string): Promise<Order>
  sendContact(input: { name: string; phone: string; message: string }): Promise<void>

  admin: {
    login(email: string, password: string): Promise<{ email: string }>
    logout(): Promise<void>
    session(): Promise<{ email: string } | null>
    stats(): Promise<DashboardStats>
    orders(q: { status?: OrderStatus | 'all'; search?: string }): Promise<Order[]>
    updateOrder(id: string, patch: Partial<Pick<Order, 'status' | 'adminNotes'>>): Promise<Order>
    products(q: { search?: string; categoryId?: string }): Promise<Product[]>
    product(id: string): Promise<Product>
    createProduct(body: ProductCreate): Promise<Product>
    updateProduct(id: string, body: ProductUpdate): Promise<Product>
    deleteProduct(id: string): Promise<void>
    uploadImage(file: File): Promise<string>
    createCategory(body: CategoryCreate): Promise<Category>
    updateCategory(id: string, body: CategoryUpdate): Promise<Category>
    deleteCategory(id: string): Promise<void>
    reviews(status?: ReviewStatus | 'all'): Promise<(Review & { product?: Product })[]>
    setReviewStatus(id: string, status: ReviewStatus): Promise<void>
    updateSettings(body: Settings): Promise<Settings>
    notifications(): Promise<AdminNotification[]>
    markNotificationsRead(): Promise<void>
  }
}

export type ApiErrorCode = 'not_found' | 'invalid' | 'unauthorized' | 'unavailable'

export class ApiError extends Error {
  readonly code: ApiErrorCode
  constructor(code: ApiErrorCode, message?: string) {
    super(message ?? code)
    this.code = code
  }
}
