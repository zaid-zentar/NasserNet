/**
 * Cash-on-delivery metrics computed from the admin's real orders list.
 *
 * Definitions (all rates are 0 to 1, null when there is nothing to divide):
 * - Confirmation rate: confirmed-or-later orders / orders the call team has
 *   decided on (confirmed-or-later plus cancelled). Orders still waiting for a
 *   call (new, no answer, postponed) are left out.
 * - Delivery rate: delivered / parcels that reached an end (delivered + returned).
 * - Refusal rate: returned / (delivered + returned), the complement of delivery.
 * - Collected revenue: totals of delivered orders, the cash actually received.
 * - Ordered value: totals of every order that was not cancelled.
 */
import { normalizeMoroccanPhone } from '@/lib/formatters'
import type { Order, OrderStatus } from '@/lib/types'

const CONFIRMED_OR_LATER: OrderStatus[] = [
  'confirmed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'returned',
]
/** Orders still in the confirmation queue. */
export const AWAITING_CALL: OrderStatus[] = ['new', 'no_answer', 'postponed']

const rate = (part: number, whole: number) => (whole > 0 ? part / whole : null)

export interface Outcome {
  orders: number
  delivered: number
  returned: number
  collected: number
  refusalRate: number | null
}

function outcome(list: Order[]): Outcome {
  const delivered = list.filter((o) => o.status === 'delivered')
  const returned = list.filter((o) => o.status === 'returned').length
  return {
    orders: list.length,
    delivered: delivered.length,
    returned,
    collected: delivered.reduce((s, o) => s + o.total, 0),
    refusalRate: rate(returned, delivered.length + returned),
  }
}

function groupBy<K>(list: Order[], key: (o: Order) => K[]): Map<K, Order[]> {
  const map = new Map<K, Order[]>()
  for (const o of list)
    for (const k of new Set(key(o))) {
      const bucket = map.get(k)
      if (bucket) bucket.push(o)
      else map.set(k, [o])
    }
  return map
}

export interface CodStats {
  total: number
  confirmationRate: number | null
  deliveryRate: number | null
  refusalRate: number | null
  collected: number
  orderedValue: number
  awaitingCall: number
  inTransit: number
  byCity: (Outcome & { city: string })[]
  byProduct: (Outcome & { productId: string; title: Order['items'][number]['title'] })[]
  bySource: (Outcome & { source: string; campaign: string | null })[]
}

export function computeCodStats(orders: Order[]): CodStats {
  const by = (s: OrderStatus[]) => orders.filter((o) => s.includes(o.status)).length
  const confirmed = by(CONFIRMED_OR_LATER)
  const cancelled = by(['cancelled'])
  const delivered = by(['delivered'])
  const returned = by(['returned'])
  const sortByVolume = <T extends Outcome>(rows: T[]) => rows.sort((a, b) => b.orders - a.orders)

  const titles = new Map<string, Order['items'][number]['title']>()
  for (const o of orders) for (const it of o.items) titles.set(it.productId, it.title)

  return {
    total: orders.length,
    confirmationRate: rate(confirmed, confirmed + cancelled),
    deliveryRate: rate(delivered, delivered + returned),
    refusalRate: rate(returned, delivered + returned),
    collected: orders.filter((o) => o.status === 'delivered').reduce((s, o) => s + o.total, 0),
    orderedValue: orders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0),
    awaitingCall: by(AWAITING_CALL),
    inTransit: by(['shipped', 'out_for_delivery']),
    byCity: sortByVolume(
      [...groupBy(orders, (o) => [o.customer.city.trim() || '—'])].map(([city, list]) => ({
        city,
        ...outcome(list),
      })),
    ),
    byProduct: sortByVolume(
      [...groupBy(orders, (o) => o.items.map((it) => it.productId))].map(([productId, list]) => ({
        productId,
        title: titles.get(productId)!,
        ...outcome(list),
      })),
    ),
    bySource: sortByVolume(
      [
        ...groupBy(orders, (o) => [
          `${o.attribution?.source ?? ''}\u0000${o.attribution?.campaign ?? ''}`,
        ]),
      ].map(([key, list]) => {
        const [source, campaign] = key.split('\u0000') as [string, string]
        return { source, campaign: campaign || null, ...outcome(list) }
      }),
    ),
  }
}

export interface DashboardStats {
  orders: number
  newOrders: number
  avgBasket: number
  daily: { date: string; orders: number; revenue: number }[]
  topProducts: { productId: string; title: Order['items'][number]['title']; sold: number }[]
  byStatus: Record<OrderStatus, number>
}

/** Day key in the browser's time zone, e.g. 2026-12-21. */
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function computeDashboard(
  orders: Order[],
  statuses: OrderStatus[],
  now = new Date(),
): DashboardStats {
  const live = orders.filter((o) => o.status !== 'cancelled')
  const daily = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now)
    d.setDate(d.getDate() - (13 - i))
    const key = dayKey(d)
    const day = orders.filter((o) => dayKey(new Date(o.createdAt)) === key)
    return {
      date: key,
      orders: day.length,
      revenue: day.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0),
    }
  })
  const sold = new Map<string, { title: Order['items'][number]['title']; sold: number }>()
  for (const o of live)
    for (const it of o.items) {
      const row = sold.get(it.productId) ?? { title: it.title, sold: 0 }
      row.sold += it.qty
      sold.set(it.productId, row)
    }
  return {
    orders: orders.length,
    newOrders: orders.filter((o) => AWAITING_CALL.includes(o.status)).length,
    avgBasket: Math.round(live.reduce((s, o) => s + o.total, 0) / Math.max(1, live.length)),
    daily,
    topProducts: [...sold]
      .map(([productId, v]) => ({ productId, ...v }))
      .sort((a, b) => b.sold - a.sold)
      .slice(0, 5),
    byStatus: Object.fromEntries(
      statuses.map((s) => [s, orders.filter((o) => o.status === s).length]),
    ) as Record<OrderStatus, number>,
  }
}

/** Normalized phone, or the raw digits when it is not a Moroccan mobile. */
export const phoneKey = (phone: string) => normalizeMoroccanPhone(phone) ?? phone.replace(/\D/g, '')

export interface PhoneHistory {
  phone: string
  orders: Order[]
  delivered: number
  returned: number
  cancelled: number
  /** Open orders: not delivered, returned or cancelled. */
  open: number
}

/** Every order per phone number, newest first. */
export function phoneHistories(orders: Order[]): Map<string, PhoneHistory> {
  const map = new Map<string, PhoneHistory>()
  for (const [phone, list] of groupBy(orders, (o) => [phoneKey(o.customer.phone)])) {
    const sorted = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const count = (s: OrderStatus) => list.filter((o) => o.status === s).length
    map.set(phone, {
      phone,
      orders: sorted,
      delivered: count('delivered'),
      returned: count('returned'),
      cancelled: count('cancelled'),
      open: list.length - count('delivered') - count('returned') - count('cancelled'),
    })
  }
  return map
}

export type RiskFlag = 'duplicate' | 'refuser' | 'blacklisted'

/**
 * Fraud and duplicate flags for one order:
 * - duplicate: another open order from the same phone,
 * - refuser: the phone has refused (returned) at least `refusalLimit` parcels,
 * - blacklisted: the phone is on the blacklist.
 */
export function riskFlags(
  order: Order,
  history: PhoneHistory | undefined,
  blacklisted: Set<string>,
  refusalLimit = 2,
): RiskFlag[] {
  const flags: RiskFlag[] = []
  const phone = phoneKey(order.customer.phone)
  const open = (history?.orders ?? []).filter(
    (o) => o.id !== order.id && !['delivered', 'returned', 'cancelled'].includes(o.status),
  )
  if (open.length > 0) flags.push('duplicate')
  if ((history?.returned ?? 0) >= refusalLimit) flags.push('refuser')
  if (blacklisted.has(phone)) flags.push('blacklisted')
  return flags
}
