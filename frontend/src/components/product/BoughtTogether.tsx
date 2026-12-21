import { useQuery } from '@tanstack/react-query'
import { Plus, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/Button'
import { Img } from '@/components/ui/Img'
import { Price } from '@/components/ui/Price'
import { useLang } from '@/hooks/useLang'
import { api } from '@/lib/api'
import { formatPrice, pick } from '@/lib/formatters'
import type { Product } from '@/lib/types'
import { cn } from '@/lib/utils'
import { cart } from '@/store/cartStore'
import { ui } from '@/store/uiStore'

/** Partners that can go straight into the cart: active, in stock, no size to pick. */
const addable = (p: Product) => p.isActive && p.stock > 0 && p.variants.length === 0

/**
 * "Frequently bought together": the current product plus up to two products
 * the admin paired with it (Product.boughtTogether). Falls back to related
 * products while none are set. `onAddMain` adds the main product with its
 * chosen size and quantity, and returns false when a size is still missing.
 */
export function BoughtTogether({
  product,
  onAddMain,
  className,
}: {
  product: Product
  onAddMain: () => boolean
  className?: string
}) {
  const { t } = useTranslation()
  const lang = useLang()
  const paired = product.boughtTogether ?? []
  const { data } = useQuery({
    queryKey: ['bought-together', product.id, paired],
    queryFn: async () =>
      paired.length
        ? api.getProductsByIds(paired)
        : (await api.getRelated(product, 12)).filter((p) => p.categoryId !== product.categoryId),
  })
  const partners = (data ?? []).filter(addable).slice(0, 2)
  const [off, setOff] = useState<string[]>([])
  if (!partners.length || product.stock <= 0) return null

  const chosen = partners.filter((p) => !off.includes(p.id))
  const total = product.priceAfter + chosen.reduce((s, p) => s + p.priceAfter, 0)
  const before = product.priceBefore + chosen.reduce((s, p) => s + p.priceBefore, 0)

  const addAll = () => {
    if (!onAddMain()) return
    for (const p of chosen) cart.add(p, 1)
    toast.success(t('bundle.added', { count: chosen.length + 1 }), { id: 'cart-add' })
    ui.open('cart')
  }

  const items = [product, ...partners]
  return (
    <section
      aria-labelledby="bundle-title"
      className={cn('rounded-3xl bg-paper-2 p-5 sm:p-8', className)}
    >
      <h2 id="bundle-title" className="font-display text-h3">
        {t('bundle.title')}
      </h2>
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-center">
        <ul className="flex items-center gap-2 sm:gap-4">
          {items.map((p, i) => {
            const isMain = i === 0
            const on = isMain || !off.includes(p.id)
            const name = pick(p.title, lang)
            return (
              <li
                key={p.id}
                className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-64 sm:gap-4"
              >
                {i > 0 && <Plus className="size-5 shrink-0 text-muted" aria-hidden />}
                <div className={cn('min-w-0 flex-1 transition-opacity', !on && 'opacity-45')}>
                  <Link
                    to={`/product/${p.slug}`}
                    className="block overflow-hidden rounded-2xl bg-surface"
                  >
                    <Img
                      src={p.images[0]!}
                      alt={name}
                      sizes="160px"
                      wrapperClassName="aspect-square"
                    />
                  </Link>
                  <label className="mt-2 flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 shrink-0 accent-ink"
                      checked={on}
                      disabled={isMain}
                      onChange={() =>
                        setOff((o) =>
                          o.includes(p.id) ? o.filter((x) => x !== p.id) : [...o, p.id],
                        )
                      }
                    />
                    <span className="line-clamp-2">
                      {isMain ? t('bundle.thisItem', { name }) : name}
                    </span>
                  </label>
                  <Price value={p.priceAfter} size="sm" className="mt-1 ps-6" />
                </div>
              </li>
            )
          })}
        </ul>
        <div className="flex flex-col gap-3 border-line max-lg:border-t max-lg:pt-6 lg:border-s lg:ps-8">
          <p className="text-sm text-muted">{t('bundle.total', { count: chosen.length + 1 })}</p>
          <p className="flex flex-wrap items-baseline gap-2">
            <span className="tabular font-display text-h2">{formatPrice(total, lang)}</span>
            {before > total && (
              <span className="tabular text-sm text-muted line-through">
                {formatPrice(before, lang)}
              </span>
            )}
          </p>
          <Button
            size="lg"
            block
            onClick={addAll}
            icon={<ShoppingBag className="size-5" aria-hidden />}
          >
            {t('bundle.addAll', { count: chosen.length + 1 })}
          </Button>
        </div>
      </div>
    </section>
  )
}
