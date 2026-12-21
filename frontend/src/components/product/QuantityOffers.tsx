import { useTranslation } from 'react-i18next'

import { useLang } from '@/hooks/useLang'
import { formatPrice } from '@/lib/formatters'
import { lineTotal, usableOffers } from '@/lib/offers'
import type { Product } from '@/lib/types'
import { cn } from '@/lib/utils'

/**
 * "Buy more, pay less" choices: one unit plus each quantity tier. Selecting a
 * tier sets the quantity; the cart applies the tier price.
 */
export function QuantityOffers({
  product,
  qty,
  onChange,
  className,
}: {
  product: Product
  qty: number
  onChange: (qty: number) => void
  className?: string
}) {
  const { t } = useTranslation()
  const lang = useLang()
  const tiers = usableOffers(product.priceAfter, product.quantityOffers).filter(
    (o) => o.qty <= product.stock,
  )
  if (!tiers.length) return null
  const options = [1, ...tiers.map((o) => o.qty)]
  const best = tiers.at(-1)!.qty

  return (
    <fieldset className={cn('flex flex-col gap-2', className)}>
      <legend className="mb-2 text-sm font-semibold">{t('offers.title')}</legend>
      {options.map((n) => {
        const total = lineTotal(n, product.priceAfter, product.quantityOffers)
        const saving = n * product.priceAfter - total
        const selected = qty === n
        return (
          <label
            key={n}
            className={cn(
              'relative flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 transition-[border-color,background-color] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink',
              selected ? 'border-ink bg-surface' : 'border-line-strong hover:border-ink',
            )}
          >
            <input
              type="radio"
              name={`offer-${product.id}`}
              className="sr-only"
              checked={selected}
              onChange={() => onChange(n)}
            />
            <span
              aria-hidden
              className={cn(
                'grid size-5 shrink-0 place-items-center rounded-full border',
                selected ? 'border-ink' : 'border-line-strong',
              )}
            >
              {selected && <span className="size-2.5 rounded-full bg-ink" />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium">
                {t('offers.units', { count: n })}
                {n === best && (
                  <span className="ms-2 rounded-full bg-sale-50 px-2 py-0.5 text-caption font-medium text-sale-700">
                    {t('offers.best')}
                  </span>
                )}
              </span>
              {saving > 0 && (
                <span className="text-caption text-mint-700">
                  {t('offers.save', { amount: formatPrice(saving, lang) })}
                </span>
              )}
            </span>
            <span className="tabular text-end">
              <span className="block font-semibold">{formatPrice(total, lang)}</span>
              {saving > 0 && (
                <span className="block text-caption text-muted line-through">
                  {formatPrice(n * product.priceAfter, lang)}
                </span>
              )}
            </span>
          </label>
        )
      })}
    </fieldset>
  )
}
