import { describe, expect, it } from 'vitest'

import { products as seedProducts } from '@/mocks/data'
import { mockApi } from '@/mocks/mockApi'
import { cart, lineKey } from '@/store/cartStore'

describe('mock api', () => {
  it('filters by category and sorts by price', async () => {
    const page = await mockApi.getProducts({ category: 'fashion', sort: 'price_asc' })
    expect(page.items.length).toBeGreaterThan(0)
    const prices = page.items.map((p) => p.priceAfter)
    expect(prices).toEqual([...prices].sort((a, b) => a - b))
  })
  it('searches across languages, ignoring accents', async () => {
    const fr = await mockApi.getProducts({ q: 'theiere' })
    const ar = await mockApi.getProducts({ q: 'براد' })
    expect(fr.items[0]?.slug).toBe('teapot-silver')
    expect(ar.items[0]?.slug).toBe('teapot-silver')
  })
  it('places an order with free delivery above the threshold', async () => {
    const order = await mockApi.placeOrder({
      items: [{ productId: 'p-001', qty: 1, variant: { size: 'M', color: null } }],
      customer: {
        fullName: 'Test User',
        phone: '0612345678',
        city: 'Rabat',
        address: '1 Rue Test',
        notes: '',
      },
      lang: 'fr',
      attribution: null,
    })
    expect(Object.keys(order).sort()).toEqual(['publicCode', 'total'])
    expect(order.publicCode).toMatch(/^NN-2026-\d{6}$/)
    const tracked = await mockApi.trackOrder(order.publicCode, '+212612345678')
    expect(tracked.deliveryFee).toBe(0)
    expect(tracked.total).toBe(order.total)
  })
})

describe('cart store', () => {
  it('merges lines and caps quantity at stock', () => {
    cart.clear()
    const p = seedProducts.find((x) => x.slug === 'tajine-clay')!
    cart.add(p, 3)
    cart.add(p, 10)
    const line = cart.get().find((l) => l.key === lineKey(p.id, null))!
    expect(line.qty).toBe(p.stock)
    cart.clear()
  })
})
