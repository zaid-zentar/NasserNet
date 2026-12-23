import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { captureAttribution, getAttribution, orderAttribution } from '@/lib/attribution'
import { saveConsent } from '@/lib/consent'
import { computeCodStats, computeDashboard, phoneHistories, riskFlags } from '@/lib/codStats'
import { lineTotal, offerSaving, usableOffers } from '@/lib/offers'
import { ORDER_STATUSES } from '@/lib/orderStatus'
import type { Order, OrderStatus } from '@/lib/types'

const L = { fr: 'Kaftan', en: 'Kaftan', ar: 'قفطان' }
let n = 0
function order(
  status: OrderStatus,
  over: Partial<Order> & { phone?: string; city?: string } = {},
): Order {
  n += 1
  const { phone = '0612345678', city = 'Rabat', ...rest } = over
  return {
    id: `o${n}`,
    publicCode: `NN-${n}`,
    items: [{ productId: 'p1', title: L, price: 200, qty: 1, variant: null }],
    customer: { fullName: 'Salma Bennani', phone, city, address: '12 Rue X', notes: '' },
    subtotal: 200,
    deliveryFee: 0,
    total: 200,
    paymentMethod: 'cod',
    status,
    adminNotes: '',
    lang: 'fr',
    createdAt: new Date(2026, 11, 20, 10, n).toISOString(),
    updatedAt: new Date(2026, 11, 20, 10, n).toISOString(),
    ...rest,
  }
}

describe('quantity offers', () => {
  const offers = [
    { qty: 2, price: 349 },
    { qty: 3, price: 480 },
  ]
  it('uses the cheapest mix of tiers and single units', () => {
    expect(lineTotal(1, 199, offers)).toBe(199)
    expect(lineTotal(2, 199, offers)).toBe(349)
    expect(lineTotal(3, 199, offers)).toBe(480)
    expect(lineTotal(4, 199, offers)).toBe(679) // 3 for 480 + 1 at 199
    expect(lineTotal(5, 199, offers)).toBe(829)
    expect(offerSaving(2, 199, offers)).toBe(49)
  })
  it('ignores tiers that are not a discount', () => {
    expect(
      usableOffers(100, [
        { qty: 2, price: 250 },
        { qty: 1, price: 50 },
      ]),
    ).toEqual([])
    expect(lineTotal(2, 100, [{ qty: 2, price: 250 }])).toBe(200)
    expect(lineTotal(3, 100, undefined)).toBe(300)
  })
})

describe('COD stats', () => {
  it('computes confirmation, delivery and refusal rates and collected cash', () => {
    const orders = [
      order('new'),
      order('no_answer'),
      order('confirmed'),
      order('shipped'),
      order('delivered', { total: 300 }),
      order('delivered', { total: 250, city: 'Fès' }),
      order('returned', { city: 'Fès' }),
      order('cancelled'),
    ]
    const s = computeCodStats(orders)
    // confirmed or later: confirmed, shipped, 2 delivered, returned = 5; cancelled = 1
    expect(s.confirmationRate).toBeCloseTo(5 / 6)
    expect(s.deliveryRate).toBeCloseTo(2 / 3)
    expect(s.refusalRate).toBeCloseTo(1 / 3)
    expect(s.collected).toBe(550)
    expect(s.orderedValue).toBe(200 * 5 + 300 + 250)
    expect(s.awaitingCall).toBe(2)
    const fes = s.byCity.find((c) => c.city === 'Fès')!
    expect(fes).toMatchObject({ orders: 2, delivered: 1, returned: 1, refusalRate: 0.5 })
  })
  it('returns null rates when there is nothing to divide', () => {
    const s = computeCodStats([order('new')])
    expect(s.confirmationRate).toBeNull()
    expect(s.deliveryRate).toBeNull()
  })
  it('groups orders by UTM source and campaign', () => {
    const fb = {
      source: 'facebook',
      medium: 'paid',
      campaign: 'ramadan',
      content: null,
      landingPath: '/lp/x',
    }
    const s = computeCodStats([
      order('delivered', { attribution: fb }),
      order('returned', { attribution: fb }),
      order('new', { attribution: null }),
    ])
    const row = s.bySource.find((r) => r.source === 'facebook')!
    expect(row).toMatchObject({ campaign: 'ramadan', orders: 2, delivered: 1, returned: 1 })
    expect(s.bySource.find((r) => r.source === '')!.orders).toBe(1)
  })
  it('builds the 14-day chart and top products from orders', () => {
    const d = computeDashboard(
      [order('delivered'), order('cancelled')],
      ORDER_STATUSES,
      new Date(2026, 11, 20, 18),
    )
    expect(d.daily).toHaveLength(14)
    expect(d.daily.at(-1)).toMatchObject({ orders: 2, revenue: 200 })
    expect(d.topProducts[0]).toMatchObject({ productId: 'p1', sold: 1 })
    expect(d.byStatus.cancelled).toBe(1)
  })
})

describe('fraud flags', () => {
  it('flags repeat phones, past refusals and the blacklist', () => {
    const a = order('new', { phone: '06 11 22 33 44' })
    const b = order('confirmed', { phone: '+212611223344' })
    const r1 = order('returned', { phone: '0611223344' })
    const r2 = order('returned', { phone: '0611223344' })
    const other = order('new', { phone: '0700000000' })
    const h = phoneHistories([a, b, r1, r2, other])
    const hist = h.get('0611223344')!
    expect(hist).toMatchObject({ returned: 2, open: 2 })
    expect(hist.orders).toHaveLength(4)
    expect(riskFlags(a, hist, new Set(['0611223344']))).toEqual([
      'duplicate',
      'refuser',
      'blacklisted',
    ])
    expect(riskFlags(other, h.get('0700000000'), new Set())).toEqual([])
  })
})

describe('attribution', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.useRealTimers())
  it('remembers utm tags with the landing path', () => {
    captureAttribution(
      new URL('https://shop.ma/lp/kaftan?utm_source=Facebook&utm_medium=paid&utm_campaign=ramadan'),
    )
    expect(getAttribution()).toEqual({
      source: 'facebook',
      medium: 'paid',
      campaign: 'ramadan',
      content: null,
      landingPath: '/lp/kaftan',
    })
  })
  it('reads ad click IDs and keeps the last tagged visit', () => {
    captureAttribution(new URL('https://shop.ma/?utm_source=google'))
    captureAttribution(new URL('https://shop.ma/product/x?ttclid=abc'))
    expect(getAttribution()?.source).toBe('tiktok')
    captureAttribution(new URL('https://shop.ma/shop'))
    expect(getAttribution()?.source).toBe('tiktok')
  })
  it('stays off the device and out of orders until analytics cookies are accepted', () => {
    const key = 'nn-attribution-v1'
    captureAttribution(new URL('https://shop.ma/?utm_source=google'))
    expect(localStorage.getItem(key)).toBeNull()
    expect(orderAttribution()).toBeNull()

    saveConsent({ analytics: true, functional: false })
    expect(localStorage.getItem(key)).toContain('google')
    expect(orderAttribution()?.source).toBe('google')

    saveConsent({ analytics: false, functional: false })
    expect(localStorage.getItem(key)).toBeNull()
    expect(orderAttribution()).toBeNull()
  })
  it('expires after 30 days', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 1))
    captureAttribution(new URL('https://shop.ma/?utm_source=instagram'))
    vi.setSystemTime(new Date(2026, 1, 5))
    expect(getAttribution()).toBeNull()
  })
})
