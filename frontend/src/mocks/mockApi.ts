/**
 * In-browser implementation of the Api interface used when VITE_USE_MOCK=true.
 * Data lives in memory (seeded from ./data) and admin edits persist for the
 * tab's lifetime. Latency is simulated so loading states are visible.
 */
import {
  ApiError,
  type Api,
  type AdminNotification,
  type ProductPage,
  type ProductQuery,
} from '@/lib/api/types'
import type { Order, OrderStatus, Product } from '@/lib/types'
import { normalizeMoroccanPhone } from '@/lib/formatters'
import { sleep } from '@/lib/utils'

import * as seed from './data'

const db = {
  settings: structuredClone(seed.settings),
  categories: structuredClone(seed.categories),
  products: structuredClone(seed.products),
  reviews: structuredClone(seed.reviews),
  orders: structuredClone(seed.orders),
  readNotifications: false,
}

const latency = (min = 180, max = 420) =>
  import.meta.env.MODE === 'test' ? Promise.resolve() : sleep(min + Math.random() * (max - min))

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

function matches(p: Product, q: string): boolean {
  const needle = norm(q.trim())
  if (!needle) return true
  const hay = norm([p.title.fr, p.title.en, p.title.ar, p.slug].join(' '))
  return needle.split(/\s+/).every((w) => hay.includes(w))
}

function filterProducts(q: ProductQuery, withPrice: boolean): Product[] {
  let list = db.products.filter((p) => p.isActive)
  if (q.category) {
    const cat = db.categories.find((c) => c.slug === q.category)
    list = list.filter((p) => p.categoryId === cat?.id)
  }
  if (q.q) list = list.filter((p) => matches(p, q.q!))
  if (q.onSale) list = list.filter((p) => p.discountPercent > 0)
  if (q.inStock) list = list.filter((p) => p.stock > 0)
  if (q.minRating) list = list.filter((p) => p.ratingAvg >= q.minRating!)
  if (withPrice) {
    if (q.minPrice != null) list = list.filter((p) => p.priceAfter >= q.minPrice!)
    if (q.maxPrice != null) list = list.filter((p) => p.priceAfter <= q.maxPrice!)
  }
  return list
}

function sortProducts(list: Product[], sort: ProductQuery['sort']): Product[] {
  const out = [...list]
  switch (sort) {
    case 'price_asc':
      return out.sort((a, b) => a.priceAfter - b.priceAfter)
    case 'price_desc':
      return out.sort((a, b) => b.priceAfter - a.priceAfter)
    case 'best_selling':
      return out.sort((a, b) => b.soldCount - a.soldCount)
    default:
      return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
}

const SESSION_KEY = 'nn-mock-admin'

export const mockApi: Api = {
  async getSettings() {
    await latency(60, 120)
    return structuredClone(db.settings)
  },
  async getCategories() {
    await latency(80, 160)
    return [...db.categories].sort((a, b) => a.order - b.order)
  },
  async getProducts(q) {
    await latency()
    const base = filterProducts(q, false)
    const prices = base.map((p) => p.priceAfter)
    const priceRange: [number, number] = prices.length
      ? [Math.min(...prices), Math.max(...prices)]
      : [0, 0]
    const list = sortProducts(filterProducts(q, true), q.sort)
    const pageSize = q.pageSize ?? 12
    const pageCount = Math.max(1, Math.ceil(list.length / pageSize))
    const page = Math.min(Math.max(1, q.page ?? 1), pageCount)
    const result: ProductPage = {
      items: list.slice((page - 1) * pageSize, page * pageSize),
      total: list.length,
      page,
      pageCount,
      priceRange,
    }
    return result
  },
  async getProduct(slug) {
    await latency()
    const p = db.products.find((x) => x.slug === slug && x.isActive)
    if (!p) throw new ApiError('not_found')
    p.views += 1
    return structuredClone(p)
  },
  async getProductsByIds(ids) {
    await latency(60, 120)
    return db.products.filter((p) => ids.includes(p.id))
  },
  async getRelated(product, limit = 8) {
    await latency()
    const same = db.products.filter(
      (p) => p.categoryId === product.categoryId && p.id !== product.id,
    )
    const others = db.products
      .filter((p) => p.categoryId !== product.categoryId)
      .sort((a, b) => b.soldCount - a.soldCount)
    return [...same, ...others].slice(0, limit)
  },
  async getReviews(productId) {
    await latency()
    return db.reviews
      .filter((r) => r.productId === productId && r.status === 'approved')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  },
  async searchSuggestions(q) {
    await latency(60, 140)
    const needle = norm(q.trim())
    if (!needle) return { products: [], categories: [] }
    return {
      products: db.products.filter((p) => p.isActive && matches(p, q)).slice(0, 5),
      categories: db.categories
        .filter((c) => norm([c.name.fr, c.name.en, c.name.ar].join(' ')).includes(needle))
        .slice(0, 3),
    }
  },
  async placeOrder(input) {
    await latency(500, 900)
    const items = input.items.map((it) => {
      const p = db.products.find((x) => x.id === it.productId)
      if (!p || p.stock < it.qty) throw new ApiError('invalid', 'out_of_stock')
      return {
        productId: p.id,
        title: p.title,
        price: p.priceAfter,
        qty: it.qty,
        variant: it.variant,
      }
    })
    const subtotal = items.reduce((s, it) => s + it.price * it.qty, 0)
    const deliveryFee = subtotal >= db.settings.freeDeliveryThreshold ? 0 : db.settings.deliveryFee
    const now = new Date().toISOString()
    const order: Order = {
      id: `o-${db.orders.length + 1}`,
      publicCode: `NN-2026-${String(1241 + db.orders.length).padStart(6, '0')}`,
      items,
      customer: input.customer,
      subtotal,
      deliveryFee,
      total: subtotal + deliveryFee,
      paymentMethod: 'cod',
      status: 'new',
      adminNotes: '',
      lang: input.lang,
      createdAt: now,
      updatedAt: now,
    }
    for (const it of items) {
      const p = db.products.find((x) => x.id === it.productId)!
      p.stock -= it.qty
      p.soldCount += it.qty
    }
    db.orders.unshift(order)
    db.readNotifications = false
    return structuredClone(order)
  },
  async trackOrder(code, phone) {
    await latency()
    const wanted = normalizeMoroccanPhone(phone)
    const o = db.orders.find(
      (x) =>
        x.publicCode.toLowerCase() === code.trim().toLowerCase() &&
        normalizeMoroccanPhone(x.customer.phone) === wanted,
    )
    if (!o) throw new ApiError('not_found')
    return structuredClone(o)
  },
  async sendContact() {
    await latency(400, 700)
  },

  admin: {
    async login(email, password) {
      await latency(400, 700)
      if (!email.includes('@') || password.length < 6) throw new ApiError('unauthorized')
      sessionStorage.setItem(SESSION_KEY, email)
      return { email }
    },
    async logout() {
      sessionStorage.removeItem(SESSION_KEY)
    },
    async session() {
      const email = sessionStorage.getItem(SESSION_KEY)
      return email ? { email } : null
    },
    async stats() {
      await latency()
      const live = db.orders.filter((o) => o.status !== 'cancelled')
      const revenue = live.filter((o) => o.status === 'delivered').reduce((s, o) => s + o.total, 0)
      const daily = Array.from({ length: 14 }, (_, i) => {
        const d = new Date()
        d.setDate(d.getDate() - (13 - i))
        const key = d.toISOString().slice(0, 10)
        const dayOrders = db.orders.filter((o) => o.createdAt.slice(0, 10) === key)
        // Seed older days with a plausible curve so the chart is not empty.
        const synthetic = dayOrders.length ? 0 : 4 + Math.round(3 * Math.sin(i / 2) + (i % 3))
        const count = dayOrders.length + synthetic
        return {
          date: key,
          orders: count,
          revenue: dayOrders.reduce((s, o) => s + o.total, 0) + synthetic * 410,
        }
      })
      const byStatus = Object.fromEntries(
        (
          ['new', 'confirmed', 'shipped', 'delivered', 'cancelled', 'no_answer'] as OrderStatus[]
        ).map((s) => [s, db.orders.filter((o) => o.status === s).length]),
      ) as Record<OrderStatus, number>
      const views = db.products.reduce((s, p) => s + p.views, 0)
      return {
        revenue,
        orders: db.orders.length,
        newOrders: byStatus.new,
        conversionRate: views ? (db.orders.length / views) * 100 * 40 : 0,
        avgBasket: Math.round(live.reduce((s, o) => s + o.total, 0) / Math.max(1, live.length)),
        daily,
        topProducts: [...db.products]
          .sort((a, b) => b.soldCount - a.soldCount)
          .slice(0, 5)
          .map((product) => ({ product, sold: product.soldCount })),
        byStatus,
      }
    },
    async orders({ status, search }) {
      await latency()
      return db.orders.filter((o) => {
        if (status && status !== 'all' && o.status !== status) return false
        if (search) {
          const s = search.toLowerCase()
          return [o.publicCode, o.customer.fullName, o.customer.phone, o.customer.city].some((v) =>
            v.toLowerCase().includes(s),
          )
        }
        return true
      })
    },
    async updateOrder(id, patch) {
      await latency(200, 400)
      const o = db.orders.find((x) => x.id === id)
      if (!o) throw new ApiError('not_found')
      Object.assign(o, patch, { updatedAt: new Date().toISOString() })
      return structuredClone(o)
    },
    async products({ search, categoryId }) {
      await latency()
      return db.products.filter(
        (p) => (!categoryId || p.categoryId === categoryId) && (!search || matches(p, search)),
      )
    },
    async product(id) {
      await latency()
      const p = db.products.find((x) => x.id === id)
      if (!p) throw new ApiError('not_found')
      return structuredClone(p)
    },
    async createProduct(body) {
      await latency(400, 700)
      if (db.products.some((p) => p.slug === body.slug)) throw new ApiError('invalid', 'slug_taken')
      const now = new Date().toISOString()
      const p: Product = {
        id: `p-${Date.now()}`,
        images: [],
        variants: [],
        isActive: true,
        isFeatured: false,
        ...body,
        discountPercent: Math.round(
          ((body.priceBefore - body.priceAfter) / body.priceBefore) * 100,
        ),
        views: 0,
        clicks: 0,
        soldCount: 0,
        ratingAvg: 0,
        ratingCount: 0,
        createdAt: now,
        updatedAt: now,
      }
      db.products.unshift(p)
      return p
    },
    async updateProduct(id, body) {
      await latency(400, 700)
      const p = db.products.find((x) => x.id === id)
      if (!p) throw new ApiError('not_found')
      Object.assign(p, body, { updatedAt: new Date().toISOString() })
      p.discountPercent = Math.round(((p.priceBefore - p.priceAfter) / p.priceBefore) * 100)
      return structuredClone(p)
    },
    async deleteProduct(id) {
      await latency()
      db.products = db.products.filter((p) => p.id !== id)
    },
    async uploadImage(file) {
      await latency(600, 1000)
      // The real backend uploads to Cloudinary; the mock keeps a local object URL.
      return URL.createObjectURL(file)
    },
    async createCategory(body) {
      await latency()
      const c = { id: `cat-${body.slug}`, ...body }
      db.categories.push(c)
      return c
    },
    async updateCategory(id, body) {
      await latency()
      const c = db.categories.find((x) => x.id === id)
      if (!c) throw new ApiError('not_found')
      Object.assign(c, body)
      return structuredClone(c)
    },
    async deleteCategory(id) {
      await latency()
      if (db.products.some((p) => p.categoryId === id))
        throw new ApiError('invalid', 'category_in_use')
      db.categories = db.categories.filter((c) => c.id !== id)
    },
    async reviews(status = 'all') {
      await latency()
      return db.reviews
        .filter((r) => status === 'all' || r.status === status)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((r) => ({ ...r, product: db.products.find((p) => p.id === r.productId) }))
    },
    async setReviewStatus(id, status) {
      await latency(150, 300)
      const r = db.reviews.find((x) => x.id === id)
      if (r) r.status = status
    },
    async updateSettings(body) {
      await latency(300, 500)
      db.settings = structuredClone(body)
      return structuredClone(db.settings)
    },
    async notifications() {
      await latency(80, 160)
      const list: AdminNotification[] = [
        ...db.orders
          .filter((o) => o.status === 'new')
          .slice(0, 4)
          .map((o) => ({
            id: `n-${o.id}`,
            kind: 'order' as const,
            refId: o.id,
            title: o.publicCode,
            createdAt: o.createdAt,
            read: db.readNotifications,
          })),
        ...db.reviews
          .filter((r) => r.status === 'pending')
          .slice(0, 2)
          .map((r) => ({
            id: `n-${r.id}`,
            kind: 'review' as const,
            refId: r.id,
            title: r.authorName,
            createdAt: r.createdAt,
            read: db.readNotifications,
          })),
        ...db.products
          .filter((p) => p.stock <= 3)
          .slice(0, 2)
          .map((p) => ({
            id: `n-${p.id}`,
            kind: 'stock' as const,
            refId: p.id,
            title: p.title.fr,
            createdAt: p.updatedAt,
            read: db.readNotifications,
          })),
      ]
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    async markNotificationsRead() {
      db.readNotifications = true
    },
  },
}
