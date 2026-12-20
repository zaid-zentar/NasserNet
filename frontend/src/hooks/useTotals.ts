import { useSettings } from '@/hooks/queries'

/** Delivery fee and totals for a cart subtotal, using the store settings. */
export function useTotals(subtotal: number) {
  const { data: settings } = useSettings()
  const threshold = settings?.freeDeliveryThreshold ?? 499
  const fee = settings?.deliveryFee ?? 35
  const delivery = subtotal === 0 || subtotal >= threshold ? 0 : fee
  return {
    subtotal,
    delivery,
    total: subtotal + delivery,
    threshold,
    fee,
    left: Math.max(0, threshold - subtotal),
  }
}
