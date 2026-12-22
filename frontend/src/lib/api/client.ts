/**
 * HTTP client for the NasserNet FastAPI backend (VITE_API_URL).
 *
 * Routes are documented in docs/api-contract.md. Catalog reads (categories,
 * products) and admin catalog writes exist in the backend today; the other
 * routes are the contract the backend still has to implement. Until it does,
 * those calls fail with `unavailable` and the UI shows its error state.
 */
import { queryCatalog, relatedProducts, suggest } from '@/lib/catalog'
import { API_URL } from '@/lib/env'
import type { Category, Order, Page, Product, Settings } from '@/lib/types'

import { ApiError, type Api, type ApiErrorCode } from './types'

/** Firebase sign-in is loaded only when an admin call needs it, never for shoppers. */
const auth = () => import('@/lib/auth')

const BASE = API_URL.replace(/\/+$/, '')
/** Backend MAX_PAGE_SIZE for cursor-paged lists. */
const PAGE_SIZE = 100
/** Safety cap when walking cursor pages (100 x 50 = 5,000 products). */
const MAX_PAGES = 50
const CATALOG_TTL = 60_000

/** Used when `GET /settings/public` is unavailable (503 until the store is configured). */
export const DEFAULT_SETTINGS: Settings = {
  storeName: 'NasserNet',
  whatsappNumber: import.meta.env.VITE_WHATSAPP_NUMBER ?? '',
  deliveryFee: 35,
  freeDeliveryThreshold: 499,
  announcementBanner: { ar: '', fr: '', en: '' },
  socialLinks: { facebook: null, instagram: null, tiktok: null, youtube: null },
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  query?: Record<string, string | number | boolean | null | undefined>
  body?: unknown
  /** Send the admin's Firebase ID token. */
  admin?: boolean
}

function codeFor(status: number, message: string): ApiErrorCode {
  // FastAPI answers an unknown route with a bare "Not Found": the endpoint is
  // not implemented yet, which is different from a missing resource.
  if (status === 404) return message === 'Not Found' ? 'unavailable' : 'not_found'
  if (status === 401 || status === 403) return 'unauthorized'
  if (status === 400 || status === 409 || status === 422 || status === 429) return 'invalid'
  return 'unavailable'
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  if (!BASE) throw new ApiError('unavailable', 'api_url_not_set')
  const url = new URL(BASE + path)
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
  }
  const headers: Record<string, string> = { Accept: 'application/json' }
  let body: BodyInit | undefined
  if (opts.body instanceof FormData) body = opts.body
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }
  if (opts.admin) headers.Authorization = `Bearer ${await (await auth()).idToken()}`

  let res: Response
  try {
    res = await fetch(url, { method: opts.method ?? 'GET', headers, body })
  } catch {
    throw new ApiError('unavailable', 'network')
  }
  if (res.status === 204) return undefined as T
  const data = (await res.json().catch(() => null)) as {
    error?: { code?: string; message?: string }
  } | null
  if (!res.ok) {
    const message = data?.error?.message ?? res.statusText
    throw new ApiError(codeFor(res.status, message), data?.error?.code ?? message)
  }
  return data as T
}

async function allPages<T>(
  path: string,
  admin = false,
  query: RequestOptions['query'] = {},
): Promise<T[]> {
  const items: T[] = []
  let cursor: string | null = null
  for (let i = 0; i < MAX_PAGES; i++) {
    const page: Page<T> = await request<Page<T>>(path, {
      query: { ...query, limit: PAGE_SIZE, cursor },
      admin,
    })
    items.push(...page.items)
    cursor = page.nextCursor
    if (!cursor) break
  }
  return items
}

/** The active catalog, loaded once and reused for a minute. */
function cached<T>(load: () => Promise<T>, ttl = CATALOG_TTL) {
  let value: Promise<T> | null = null
  let at = 0
  return () => {
    if (!value || Date.now() - at > ttl) {
      at = Date.now()
      value = load().catch((e: unknown) => {
        value = null
        throw e
      })
    }
    return value
  }
}

const catalog = cached(() => allPages<Product>('/products'))
const categoryList = cached(() => request<Category[]>('/categories'))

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

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

/**
 * Admin image upload, straight from the browser to Cloudinary. The backend only
 * signs the request (folder, formats, timestamp), so the API secret never reaches
 * the browser and the file never goes through the API.
 */
async function uploadToCloudinary(file: File): Promise<string> {
  if (!IMAGE_TYPES.has(file.type)) throw new ApiError('invalid', 'file_type')
  const sig = await request<UploadSignature>('/admin/uploads/sign', {
    method: 'POST',
    admin: true,
  })
  if (file.size > sig.maxFileSize) throw new ApiError('invalid', 'file_too_large')

  const form = new FormData()
  form.append('file', file)
  form.append('api_key', sig.apiKey)
  form.append('timestamp', String(sig.timestamp))
  form.append('signature', sig.signature)
  form.append('folder', sig.folder)
  form.append('allowed_formats', sig.allowedFormats)

  let res: Response
  try {
    res = await fetch(sig.uploadUrl, { method: 'POST', body: form })
  } catch {
    throw new ApiError('unavailable', 'network')
  }
  const data = (await res.json().catch(() => null)) as { secure_url?: string } | null
  if (!res.ok || !data?.secure_url) throw new ApiError('invalid', 'upload_failed')
  return data.secure_url
}

async function upload(path: string, file: File, admin: boolean): Promise<string> {
  const form = new FormData()
  form.append('file', file)
  const { url } = await request<{ url: string }>(path, { method: 'POST', body: form, admin })
  return url
}

export const httpApi: Api = {
  async getSettings() {
    try {
      return await request<Settings>('/settings/public')
    } catch (e) {
      if (e instanceof ApiError && e.code === 'unavailable') return DEFAULT_SETTINGS
      throw e
    }
  },
  getCategories: () => categoryList(),
  async getProducts(q) {
    const [products, categories] = await Promise.all([catalog(), categoryList()])
    return queryCatalog(products, categories, q)
  },
  getProduct: (slug) => request<Product>(`/products/${encodeURIComponent(slug)}`),
  async getProductsByIds(ids) {
    const products = await catalog()
    return ids.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => !!p)
  },
  async getRelated(product, limit) {
    return relatedProducts(await catalog(), product, limit)
  },
  getReviews: (productId) => request(`/products/${encodeURIComponent(productId)}/reviews`),
  submitReview: (input) => request('/reviews', { method: 'POST', body: input }),
  uploadReviewPhoto: (file) => upload('/reviews/photos', file, false),
  async searchSuggestions(q) {
    const [products, categories] = await Promise.all([catalog(), categoryList()])
    return suggest(products, categories, q)
  },
  placeOrder: (input) => request('/orders', { method: 'POST', body: input }),
  trackOrder: (code, phone) => request('/orders/track', { method: 'POST', body: { code, phone } }),
  sendContact: (input) => request('/contact', { method: 'POST', body: input }),

  admin: {
    login: async (email, password) => (await auth()).signIn(email, password),
    logout: async () => (await auth()).signOut(),
    session: async () => (await auth()).currentAdmin(),
    // The backend pages orders by cursor; the dashboard computes over the whole list.
    orders: ({ status, search }) =>
      allPages<Order>('/admin/orders', true, {
        status: status === 'all' ? undefined : status,
        search,
      }),
    updateOrder: (id, patch) =>
      request(`/admin/orders/${id}`, { method: 'PATCH', body: patch, admin: true }),
    logCall: (id, input) =>
      request(`/admin/orders/${id}/calls`, { method: 'POST', body: input, admin: true }),
    blacklist: () => request('/admin/blacklist', { admin: true }),
    addToBlacklist: (input) =>
      request('/admin/blacklist', { method: 'POST', body: input, admin: true }),
    removeFromBlacklist: (id) =>
      request(`/admin/blacklist/${id}`, { method: 'DELETE', admin: true }),
    async products({ search, categoryId }) {
      const all = await allPages<Product>(
        categoryId
          ? `/admin/products?categoryId=${encodeURIComponent(categoryId)}`
          : '/admin/products',
        true,
      )
      return search ? queryCatalog(all, [], { q: search, pageSize: all.length || 1 }).items : all
    },
    product: (id) => request(`/admin/products/${id}`, { admin: true }),
    createProduct: (body) => request('/admin/products', { method: 'POST', body, admin: true }),
    updateProduct: (id, body) =>
      request(`/admin/products/${id}`, { method: 'PATCH', body, admin: true }),
    deleteProduct: (id) => request(`/admin/products/${id}`, { method: 'DELETE', admin: true }),
    uploadImage: (file) => uploadToCloudinary(file),
    createCategory: (body) => request('/admin/categories', { method: 'POST', body, admin: true }),
    updateCategory: (id, body) =>
      request(`/admin/categories/${id}`, { method: 'PATCH', body, admin: true }),
    deleteCategory: (id) => request(`/admin/categories/${id}`, { method: 'DELETE', admin: true }),
    reviews: (status) =>
      request('/admin/reviews', {
        query: { status: status === 'all' ? undefined : status },
        admin: true,
      }),
    setReviewStatus: (id, status) =>
      request(`/admin/reviews/${id}`, { method: 'PATCH', body: { status }, admin: true }),
    updateSettings: (body) => request('/admin/settings', { method: 'PUT', body, admin: true }),
  },
}
