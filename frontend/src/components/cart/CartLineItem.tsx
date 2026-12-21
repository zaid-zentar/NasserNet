import { Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Img } from '@/components/ui/Img'
import { Price } from '@/components/ui/Price'
import { Quantity } from '@/components/ui/Quantity'
import { useLang } from '@/hooks/useLang'
import { formatPrice, pick } from '@/lib/formatters'
import { cn } from '@/lib/utils'
import { cart, cartLineTotal, type CartLine } from '@/store/cartStore'

export function CartLineItem({
  line,
  onNavigate,
  className,
}: {
  line: CartLine
  onNavigate?: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const lang = useLang()
  const name = pick(line.title, lang)
  const variant = [line.variant?.size, line.variant?.color].filter(Boolean).join(' / ')

  const remove = () => {
    const removed = cart.remove(line.key)
    if (!removed) return
    toast((tt) => (
      <span className="flex items-center gap-3">
        {t('cart.removed')}
        <button
          className="rounded-full px-2 py-1 font-semibold text-saffron-300 hover:bg-white/10"
          onClick={() => {
            cart.restore(removed)
            toast.dismiss(tt.id)
          }}
        >
          {t('cart.undo')}
        </button>
      </span>
    ))
  }

  return (
    <li className={cn('flex gap-3 py-4', className)}>
      <Link to={`/product/${line.slug}`} onClick={onNavigate} className="shrink-0">
        <Img
          src={line.image}
          alt={name}
          sizes="88px"
          wrapperClassName="aspect-[4/5] w-20 rounded-xl sm:w-22"
        />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <Link
            to={`/product/${line.slug}`}
            onClick={onNavigate}
            className="line-clamp-2 text-sm font-semibold hover:text-ink"
          >
            {name}
          </Link>
          <button
            type="button"
            onClick={remove}
            aria-label={t('cart.remove', { name })}
            className="-me-1.5 -mt-1 grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-sale-50 hover:text-sale-600"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
        {variant && <p className="text-caption text-muted">{variant}</p>}
        <div className="mt-auto flex flex-wrap items-end justify-between gap-2 pt-1">
          <Quantity
            size="sm"
            value={line.qty}
            max={line.stock}
            onChange={(q) => cart.setQty(line.key, q)}
          />
          <div className="text-end">
            {cartLineTotal(line) < line.qty * line.price ? (
              <>
                <Price value={cartLineTotal(line)} before={line.qty * line.price} size="sm" />
                <p className="text-caption font-medium text-mint-700">{t('cart.offerApplied')}</p>
              </>
            ) : (
              <>
                <Price value={cartLineTotal(line)} size="sm" />
                {line.qty > 1 && (
                  <p className="tabular text-caption text-muted">
                    {line.qty} × {formatPrice(line.price, lang)}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        {line.qty >= line.stock && (
          <p className="text-caption font-medium text-warning">
            {t('cart.maxStock', { count: line.stock })}
          </p>
        )}
      </div>
    </li>
  )
}
