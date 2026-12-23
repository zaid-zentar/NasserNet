/**
 * Dev-only in-browser implementation of the Api interface (`npm run dev:mock`).
 * Data lives in memory (seeded from ./data) and admin edits persist for the
 * tab's lifetime. Latency is simulated so loading states are visible. Builds
 * never include this file: see src/lib/api/index.ts.
 */
import { ApiError, type Api } from '@/lib/api/types'
import { queryCatalog, relatedProducts, suggest, matchesQuery } from '@/lib/catalog'
import { lineTotal } from '@/lib/offers'
import type { Order, Product, Review } from '@/lib/types'
import { normalizeMoroccanPhone } from '@/lib/formatters'
import { sleep } from '@/lib/utils'

import * as seed from './data'

const db = {
  settings: structuredClone(seed.settings),
  categories: structuredClone(seed.categories),
  products: structuredClone(seed.products),
  reviews: structuredClone(seed.reviews),
  orders: structuredClone(seed.orders),
  blacklist: structuredClone(seed.blacklist),
}

const latency = (min = 180, max = 420) =>
  import.meta.env.MODE === 'test' ? Promise.resolve() : sleep(min + Math.random() * (max - min))

function ordersCsv(orders: Order[]): Blob {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
  const rows = [
    ['publicCode', 'createdAt', 'status', 'fullName', 'phone', 'city', 'total'],
    ...orders.map((o) => [
      o.publicCode,
      o.createdAt,
      o.status,
      o.customer.fullName,
      o.customer.phone,
      o.customer.city,
      o.total,
    ]),
  ]
  return new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  })
}

export const mockApi: Api = {
  features: {
    trackOrder: true,
    contactForm: true,
    reviewPhotos: true,
    blacklist: true,
    productExtras: true,
    callLog: true,
  },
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
    return queryCatalog(db.products, db.categories, q)
  },
  async getProduct(slug) {
    await latency()
    const p = db.products.find((x) => x.slug === slug && x.isActive)
    if (!p) throw new ApiError('not_found')
    p.views = (p.views ?? 0) + 1
    return structuredClone(p)
  },
  async getProductsByIds(ids) {
    await latency(60, 120)
    return db.products.filter((p) => ids.includes(p.id))
  },
  async getRelated(product, limit = 8) {
    await latency()
    return relatedProducts(db.products, product, limit)
  },
  async getReviews(productId) {
    await latency()
    return db.reviews
      .filter((r) => r.productId === productId && r.status === 'approved')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  },
  async submitReview(input) {
    await latency(400, 700)
    const phone = normalizeMoroccanPhone(input.phone ?? '')
    const review: Review = {
      id: `r-${Date.now()}`,
      productId: input.productId,
      authorName: input.authorName,
      rating: input.rating,
      comment: input.comment,
      photos: input.photos,
      verifiedBuyer: db.orders.some(
        (o) =>
          o.status === 'delivered' &&
          normalizeMoroccanPhone(o.customer.phone) === phone &&
          o.items.some((it) => it.productId === input.productId),
      ),
      status: 'pending',
      createdAt: new Date().toISOString(),
    }
    db.reviews.unshift(review)
  },
  async uploadReviewPhoto(file) {
    await latency(500, 900)
    return URL.createObjectURL(file)
  },
  async searchSuggestions(q) {
    await latency(60, 140)
    return suggest(db.products, db.categories, q)
  },
  async placeOrder(input) {
    await latency(500, 900)
    const items = input.items.map((it) => {
      const p = db.products.find((x) => x.id === it.productId)
      if (!p || p.stock < it.qty)
        throw new ApiError('invalid', 'out_of_stock', { reason: 'out_of_stock', status: 409 })
      return {
        productId: p.id,
        title: p.title,
        price: p.priceAfter,
        qty: it.qty,
        variant: it.variant,
        lineTotal: lineTotal(it.qty, p.priceAfter, p.quantityOffers),
      }
    })
    const subtotal = items.reduce((s, it) => s + it.lineTotal, 0)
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
      callAttempts: 0,
      lastCallAt: null,
      nextCallAt: null,
      attribution: input.attribution,
      createdAt: now,
      updatedAt: now,
    }
    for (const it of items) {
      const p = db.products.find((x) => x.id === it.productId)!
      p.stock -= it.qty
      p.soldCount += it.qty
    }
    db.orders.unshift(order)
    // Same answer as the backend: the code and the amount, nothing internal.
    return { publicCode: order.publicCode, total: order.total }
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
    async dashboard() {
      await latency()
      const live = db.products.filter((p) => p.isActive)
      const byStock = [...live].sort((a, b) => a.stock - b.stock).filter((p) => p.stock <= 5)
      const sold = db.orders.filter((o) => o.status !== 'cancelled' && o.status !== 'returned')
      const revenue = sold.reduce((s, o) => s + o.total, 0)
      return {
        kpis: {
          orders: db.orders.length,
          revenue,
          averageOrderValue: sold.length ? Math.round(revenue / sold.length) : 0,
          newOrdersWaiting: db.orders.filter((o) => o.status === 'new').length,
          conversionRate: 0.031,
          cancellationRate:
            db.orders.filter((o) => o.status === 'cancelled').length /
            Math.max(1, db.orders.length),
          sessionsWithViews: 1840,
        },
        mostViewed: [...live]
          .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
          .slice(0, 5)
          .map((p) => ({ productId: p.id, title: p.title, value: p.views ?? 0 })),
        lowStock: byStock.map((p) => ({ productId: p.id, title: p.title, stock: p.stock })),
        recommendations: byStock.slice(0, 2).map((p) => ({
          type: 'restock_now',
          productId: p.id,
          messageKey: 'dashboard.recommendations.restockNow',
          params: { stock: p.stock, sold: p.soldCount, averageSold: 4 },
          severity: 'high' as const,
        })),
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
    async exportOrders(q) {
      return ordersCsv(await mockApi.admin.orders(q))
    },
    async newOrders(since) {
      await latency(60, 120)
      const newer = db.orders
        .filter((o) => o.createdAt > since)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      return {
        count: newer.length,
        latest: newer.slice(0, 5).map((o) => ({
          id: o.id,
          publicCode: o.publicCode,
          customerName: o.customer.fullName,
          total: o.total,
          createdAt: o.createdAt,
        })),
        serverTime: new Date().toISOString(),
      }
    },
    async updateOrder(id, patch) {
      await latency(200, 400)
      const o = db.orders.find((x) => x.id === id)
      if (!o) throw new ApiError('not_found')
      Object.assign(o, patch, { updatedAt: new Date().toISOString() })
      return structuredClone(o)
    },
    async logCall(id, input) {
      await latency(200, 400)
      const o = db.orders.find((x) => x.id === id)
      if (!o) throw new ApiError('not_found')
      const now = new Date().toISOString()
      o.callAttempts = (o.callAttempts ?? 0) + 1
      o.lastCallAt = now
      o.status = input.outcome
      o.nextCallAt =
        input.outcome === 'no_answer' || input.outcome === 'postponed'
          ? (input.nextCallAt ?? null)
          : null
      if (input.note) o.adminNotes = [o.adminNotes, input.note].filter(Boolean).join('\n')
      o.updatedAt = now
      return structuredClone(o)
    },
    async blacklist() {
      await latency(100, 200)
      return structuredClone(db.blacklist)
    },
    async addToBlacklist({ phone, reason }) {
      await latency(200, 400)
      const normalized = normalizeMoroccanPhone(phone) ?? phone
      if (db.blacklist.some((b) => b.phone === normalized))
        throw new ApiError('invalid', 'already_blacklisted')
      const entry = {
        id: `bl-${Date.now()}`,
        phone: normalized,
        reason,
        createdAt: new Date().toISOString(),
      }
      db.blacklist.unshift(entry)
      return structuredClone(entry)
    },
    async removeFromBlacklist(id) {
      await latency(150, 300)
      db.blacklist = db.blacklist.filter((b) => b.id !== id)
    },
    async products({ search, categoryId }) {
      await latency()
      return db.products.filter(
        (p) => (!categoryId || p.categoryId === categoryId) && (!search || matchesQuery(p, search)),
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
    async uploadImage(file, onProgress) {
      for (const step of [0.25, 0.5, 0.75]) {
        await latency(150, 250)
        onProgress?.(step)
      }
      onProgress?.(1)
      // The real backend uploads to Cloudinary; the mock keeps a local object URL.
      return URL.createObjectURL(file)
    },
    async categories() {
      await latency()
      return structuredClone(db.categories).sort((a, b) => a.order - b.order)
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
    async settings() {
      await latency(100, 200)
      return structuredClone(db.settings)
    },
    async updateSettings(body) {
      await latency(300, 500)
      db.settings = structuredClone(body)
      return structuredClone(db.settings)
    },
  },
}
