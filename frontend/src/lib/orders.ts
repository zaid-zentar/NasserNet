import type { LocalizedText } from '@/lib/types'

/** sessionStorage key holding the order just placed, read by the success page. */
export const LAST_ORDER_KEY = 'nn-last-order'

/**
 * What the success page shows. `POST /orders` answers only `{ publicCode, total }`,
 * so the rest comes from the cart and the checkout form in this browser.
 */
export interface OrderReceipt {
  publicCode: string
  total: number
  customer: { fullName: string; phone: string }
  items: { productId: string; title: LocalizedText; qty: number; lineTotal: number }[]
}

export function saveReceipt(receipt: OrderReceipt) {
  try {
    sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify(receipt))
  } catch {
    // Private mode or full storage: the success page then shows the code only.
  }
}
