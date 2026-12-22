/**
 * The real data layer: the NasserNet FastAPI backend at `VITE_API_URL`
 * (`.../api/v1`), through the axios instance in ./http.ts.
 *
 * It adapts the backend's JSON to the UI types where they differ (review pages,
 * admin review lists without the product, public products without counters) so
 * components stay the same in mock and real mode. Routes: docs/api-endpoints.md.
 */
import axios from 'axios'

import { queryCatalog, relatedProducts, suggest } from '@/lib/catalog'
import { MAX_SOURCE_BYTES, prepareImage } from '@/lib/prepareImage'
import type {
  BlacklistEntry,
  Category,
  DashboardInsights,
  Order,
  Page,
  Product,
  Review,
  Settings,
  TrackedOrder,
} from '@/lib/types'

import { get, send, toApiError } from './http'
import {
  ApiError,
  type Api,
  type NewOrdersSummary,
  type OrderFilters,
  type UploadProgress,
} from './types'

/** Backend MAX_PAGE_SIZE for cursor-paged lists (reviews allow 50). */
const PAGE_SIZE = 100
const REVIEW_PAGE_SIZE = 50
/** Safety cap when walking cursor pages (100 x 50 = 5,000 items). */
const MAX_PAGES = 50
const CATALOG_TTL = 60_000

/** Used when `GET /settings/public` answers 503 (the store is not configured yet). */
export const DEFAULT_SETTINGS: Settings = {
  storeName: 'NasserNet',
  whatsappNumber: import.meta.env.VITE_WHATSAPP_NUMBER ?? '',
  deliveryFee: 35,
  freeDeliveryThreshold: 499,
  announcementBanner: { ar: '', fr: '', en: '' },
  socialLinks: { facebook: null, instagram: null, tiktok: null, youtube: null },
  business: { legalName: '', email: '', address: '', ice: '', rc: '' },
}

type Query = Record<string, string | number | boolean | null | undefined>

/** Drops empty values so they are not sent as `?status=`. */
function params(query: Query): Record<string, string | number | boolean> {
  return Object.fromEntries(
    Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ''),
  ) as Record<string, string | number | boolean>
}

async function allPages<T>(path: string, query: Query = {}, pageSize = PAGE_SIZE): Promise<T[]> {
  const items: T[] = []
  let cursor: string | null = null
  for (let i = 0; i < MAX_PAGES; i++) {
    const page: Page<T> = await get<Page<T>>(path, {
      params: params({ ...query, limit: pageSize, cursor }),
    })
    items.push(...page.items)
    cursor = page.nextCursor
    if (!cursor) break
  }
  return items
}

/** A value loaded once and reused for `ttl` ms; a failure is not cached. */
function cached<T>(load: () => Promise<T>, ttl = CATALOG_TTL) {
  let value: Promise<T> | null = null
  let at = 0
  const read = () => {
    if (!value || Date.now() - at > ttl) {
      at = Date.now()
      value = load().catch((e: unknown) => {
        value = null
        throw e
      })
    }
    return value
  }
  read.clear = () => {
    value = null
  }
  return read
}

/** Public products have no internal counters; the UI types allow that. */
const catalog = cached(() => allPages<Product>('/products'))
const categoryList = cached(() => get<Category[]>('/categories'))
/** Admin product list, used to show each review's product. */
const adminCatalog = cached(() => allPages<Product>('/admin/products'), 30_000)

/** After an admin write, the storefront lists must not serve the old copy. */
export function invalidateCatalog() {
  catalog.clear()
  categoryList.clear()
  adminCatalog.clear()
}

// --- Reviews ----------------------------------------------------------------

/** `GET /products/{id}/reviews` item: an approved review. */
interface PublicReview {
  id: string
  authorName: string
  rating: number
  comment: string
  createdAt: string
}

interface ProductReviewsPage {
  items: PublicReview[]
  nextCursor: string | null
}

// --- Uploads ----------------------------------------------------------------

/** `POST /admin/uploads/sign`: fields to send to Cloudinary with the file. */
interface UploadSignature {
  uploadUrl: string
  apiKey: string
  timestamp: number
  signature: string
  folder: string
  allowedFormats: string
  maxFileSize: number
}

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

/**
 * Admin image upload, straight from the browser to Cloudinary. The backend only
 * signs the request (folder, formats, timestamp), so the API secret never
 * reaches the browser and the file never goes through the API.
 */
async function uploadToCloudinary(picked: File, onProgress?: UploadProgress): Promise<string> {
  if (!IMAGE_TYPES.includes(picked.type)) {
    throw new ApiError('invalid', 'file_type', { reason: 'validation' })
  }
  if (picked.size > MAX_SOURCE_BYTES) {
    throw new ApiError('invalid', 'file_too_large', { reason: 'validation' })
  }
  const file = await prepareImage(picked)
  if (file.size > MAX_IMAGE_BYTES) {
    throw new ApiError('invalid', 'file_too_large', { reason: 'validation' })
  }
  const sig = await send<UploadSignature>('post', '/admin/uploads/sign')
  if (file.size > sig.maxFileSize) {
    throw new ApiError('invalid', 'file_too_large', { reason: 'validation' })
  }

  const form = new FormData()
  form.append('file', file)
  form.append('api_key', sig.apiKey)
  form.append('timestamp', String(sig.timestamp))
  form.append('signature', sig.signature)
  form.append('folder', sig.folder)
  form.append('allowed_formats', sig.allowedFormats)

  try {
    // A plain axios call: Cloudinary must not receive the admin's token.
    const { data } = await axios.post<{ secure_url?: string }>(sig.uploadUrl, form, {
      timeout: 120_000,
      onUploadProgress: (e) => {
        if (onProgress && e.total) onProgress(Math.min(1, e.loaded / e.total))
      },
    })
    if (!data.secure_url) throw new ApiError('invalid', 'upload_failed', { reason: 'unknown' })
    onProgress?.(1)
    return data.secure_url
  } catch (e) {
    if (e instanceof ApiError) throw e
    const err = toApiError(e)
    // Cloudinary's own 4xx (wrong format, too large): not a backend validation.
    throw err.status && err.status < 500
      ? new ApiError('invalid', 'upload_rejected', { reason: 'validation', status: err.status })
      : err
  }
}

/** Not served by this backend: the UI hides the feature (see `features`). */
const notSupported = () =>
  Promise.reject(new ApiError('unavailable', 'not_supported', { reason: 'not_supported' }))

export const httpApi: Api = {
  features: {
    trackOrder: true,
    contactForm: false,
    reviewPhotos: false,
    blacklist: true,
    productExtras: true,
    callLog: true,
  },

  async getSettings() {
    try {
      return await get<Settings>('/settings/public')
    } catch (e) {
      if (e instanceof ApiError && e.reason === 'server_unavailable' && e.status === 503) {
        return DEFAULT_SETTINGS
      }
      throw e
    }
  },
  getCategories: () => categoryList(),
  async getProducts(q) {
    const [products, categories] = await Promise.all([catalog(), categoryList()])
    return queryCatalog(products, categories, q)
  },
  getProduct: (slug) => get<Product>(`/products/${encodeURIComponent(slug)}`),
  async getProductsByIds(ids) {
    const products = await catalog()
    return ids.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => !!p)
  },
  async getRelated(product, limit) {
    return relatedProducts(await catalog(), product, limit)
  },
  async getReviews(productId) {
    const page = await get<ProductReviewsPage>(
      `/products/${encodeURIComponent(productId)}/reviews`,
      { params: { limit: REVIEW_PAGE_SIZE } },
    )
    return page.items.map((r): Review => ({
      ...r,
      productId,
      status: 'approved',
      photos: [],
      verifiedBuyer: false,
    }))
  },
  async submitReview({ productId, authorName, rating, comment, website }) {
    await send('post', `/products/${encodeURIComponent(productId)}/reviews`, {
      authorName,
      rating,
      comment,
      website: website ?? '',
    })
  },
  uploadReviewPhoto: notSupported,
  async searchSuggestions(q) {
    const [products, categories] = await Promise.all([catalog(), categoryList()])
    return suggest(products, categories, q)
  },
  async placeOrder({ items, customer, lang, attribution, sessionId, website }) {
    const placed = await send<{ publicCode: string; total: number }>('post', '/orders', {
      items,
      customer,
      lang,
      // Only with analytics consent; never personal data.
      ...(sessionId ? { sessionId } : {}),
      ...(attribution ? { attribution } : {}),
      website: website ?? '',
    })
    catalog.clear() // stock changed
    return placed
  },
  trackOrder: (code, phone) =>
    send<TrackedOrder>('post', '/orders/track', { code: code.trim(), phone }),
  sendContact: notSupported,

  admin: {
    dashboard: (range) => get<DashboardInsights>('/admin/dashboard', { params: { range } }),
    // The backend pages orders by cursor; the dashboard computes over the whole list.
    orders: ({ status, search }: OrderFilters) =>
      allPages<Order>('/admin/orders', {
        status: status === 'all' ? undefined : status,
        search,
      }),
    async exportOrders({ status, search }: OrderFilters) {
      return get<Blob>('/admin/orders/export.csv', {
        params: params({ status: status === 'all' ? undefined : status, search }),
        responseType: 'blob',
        timeout: 60_000,
      })
    },
    categories: () => get<Category[]>('/admin/categories'),
    newOrders: (since) => get<NewOrdersSummary>('/admin/orders/summary', { params: { since } }),
    updateOrder: (id, patch) =>
      send<Order>('patch', `/admin/orders/${encodeURIComponent(id)}`, patch),
    logCall: (id, { outcome, nextCallAt, note }) =>
      send<Order>('post', `/admin/orders/${encodeURIComponent(id)}/calls`, {
        outcome,
        nextCallAt: nextCallAt ?? null,
        note: note?.trim() ?? '',
      }),
    blacklist: () => get<BlacklistEntry[]>('/admin/blacklist'),
    addToBlacklist: (input) => send<BlacklistEntry>('post', '/admin/blacklist', input),
    async removeFromBlacklist(id) {
      await send('delete', `/admin/blacklist/${encodeURIComponent(id)}`)
    },
    async products({ search, categoryId }) {
      const all = await allPages<Product>('/admin/products', { categoryId })
      return search ? queryCatalog(all, [], { q: search, pageSize: all.length || 1 }).items : all
    },
    product: (id) => get<Product>(`/admin/products/${encodeURIComponent(id)}`),
    async createProduct(body) {
      const created = await send<Product>('post', '/admin/products', body)
      invalidateCatalog()
      return created
    },
    async updateProduct(id, body) {
      const updated = await send<Product>(
        'patch',
        `/admin/products/${encodeURIComponent(id)}`,
        body,
      )
      invalidateCatalog()
      return updated
    },
    async deleteProduct(id) {
      await send('delete', `/admin/products/${encodeURIComponent(id)}`)
      invalidateCatalog()
    },
    uploadImage: (file, onProgress) => uploadToCloudinary(file, onProgress),
    async createCategory(body) {
      const created = await send<Category>('post', '/admin/categories', body)
      invalidateCatalog()
      return created
    },
    async updateCategory(id, body) {
      const updated = await send<Category>(
        'patch',
        `/admin/categories/${encodeURIComponent(id)}`,
        body,
      )
      invalidateCatalog()
      return updated
    },
    async deleteCategory(id) {
      await send('delete', `/admin/categories/${encodeURIComponent(id)}`)
      invalidateCatalog()
    },
    async reviews(status) {
      const [reviews, products] = await Promise.all([
        allPages<Review>(
          '/admin/reviews',
          { status: status === 'all' ? undefined : status },
          REVIEW_PAGE_SIZE,
        ),
        adminCatalog(),
      ])
      return reviews.map((r) => ({ ...r, product: products.find((p) => p.id === r.productId) }))
    },
    async setReviewStatus(id, status) {
      await send('patch', `/admin/reviews/${encodeURIComponent(id)}`, { status })
      catalog.clear() // the product's rating changed
    },
    async settings() {
      try {
        return await get<Settings>('/admin/settings')
      } catch (e) {
        // 404 until the settings are saved once: start from the defaults.
        if (e instanceof ApiError && e.code === 'not_found') return DEFAULT_SETTINGS
        throw e
      }
    },
    updateSettings: (body) => send<Settings>('put', '/admin/settings', body),
  },
}
