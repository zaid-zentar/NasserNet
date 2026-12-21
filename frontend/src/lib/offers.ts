import type { QuantityOffer } from '@/lib/types'

/** Valid tiers only: 2 units or more, cheaper than buying them one by one. */
export function usableOffers(unit: number, offers: QuantityOffer[] | undefined): QuantityOffer[] {
  return (offers ?? [])
    .filter((o) => o.qty >= 2 && o.price > 0 && o.price < o.qty * unit)
    .sort((a, b) => a.qty - b.qty)
}

/**
 * Cheapest total for `qty` units, combining offer tiers and single units.
 * Example with "2 for 349" at 199 each: 3 units cost 349 + 199 = 548.
 */
export function lineTotal(qty: number, unit: number, offers?: QuantityOffer[]): number {
  const tiers = usableOffers(unit, offers)
  if (qty <= 0) return 0
  if (!tiers.length) return qty * unit
  const best = new Array<number>(qty + 1).fill(Infinity)
  best[0] = 0
  for (let n = 1; n <= qty; n++) {
    best[n] = best[n - 1]! + unit
    for (const t of tiers) if (t.qty <= n) best[n] = Math.min(best[n]!, best[n - t.qty]! + t.price)
  }
  return best[qty]!
}

/** What the customer saves on `qty` units compared with the unit price. */
export const offerSaving = (qty: number, unit: number, offers?: QuantityOffer[]) =>
  qty * unit - lineTotal(qty, unit, offers)
