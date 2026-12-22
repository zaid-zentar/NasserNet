import { track } from '@/lib/analytics'
import { lineTotal } from '@/lib/offers'
import type { Product, ProductVariant, QuantityOffer } from '@/lib/types'

import { createStore } from './createStore'

export interface CartLine {
  /** productId + variant, so two sizes of one product are two lines. */
  key: string
  productId: string
  slug: string
  title: Product['title']
  image: string
  price: number
  priceBefore: number
  stock: number
  qty: number
  variant: ProductVariant | null
  /** Quantity tiers of the product when it was added. */
  offers?: QuantityOffer[]
}

/** Price of a cart line, with any quantity offer applied. */
export const cartLineTotal = (l: CartLine) => lineTotal(l.qty, l.price, l.offers)

const STORAGE_KEY = 'nn-cart-v1'

function load(): CartLine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as CartLine[]) : []
  } catch {
    return []
  }
}

const store = createStore<CartLine[]>(typeof localStorage === 'undefined' ? [] : load())
store.subscribe(() => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store.get()))
  } catch {
    /* storage full or disabled: the cart still works for this tab */
  }
})

export const lineKey = (productId: string, variant: ProductVariant | null) =>
  `${productId}::${variant?.size ?? ''}::${variant?.color ?? ''}`

export const cart = {
  add(product: Product, qty = 1, variant: ProductVariant | null = null) {
    const key = lineKey(product.id, variant)
    track('add_to_cart', product.id)
    store.set((lines) => {
      const existing = lines.find((l) => l.key === key)
      if (existing) {
        return lines.map((l) =>
          l.key === key
            ? { ...l, qty: Math.min(l.stock, l.qty + qty), offers: product.quantityOffers ?? [] }
            : l,
        )
      }
      return [
        ...lines,
        {
          key,
          productId: product.id,
          slug: product.slug,
          title: product.title,
          image: product.images[0] ?? '',
          price: product.priceAfter,
          priceBefore: product.priceBefore,
          stock: product.stock,
          qty: Math.min(product.stock, qty),
          variant,
          offers: product.quantityOffers ?? [],
        },
      ]
    })
  },
  setQty(key: string, qty: number) {
    store.set((lines) =>
      lines.map((l) => (l.key === key ? { ...l, qty: Math.max(1, Math.min(l.stock, qty)) } : l)),
    )
  },
  remove(key: string): CartLine | undefined {
    const line = store.get().find((l) => l.key === key)
    store.set((lines) => lines.filter((l) => l.key !== key))
    return line
  },
  restore(line: CartLine) {
    store.set((lines) => (lines.some((l) => l.key === line.key) ? lines : [...lines, line]))
  },
  clear() {
    store.set([])
  },
  get: store.get,
}

export const useCartLines = () => store.useStore((s) => s)
export const useCartCount = () => store.useStore((s) => s.reduce((n, l) => n + l.qty, 0))
export const useCartSubtotal = () =>
  store.useStore((s) => s.reduce((n, l) => n + cartLineTotal(l), 0))
