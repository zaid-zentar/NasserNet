import { m, useReducedMotion } from 'framer-motion'
import { Check, Plus } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Img } from '@/components/ui/Img'
import { DiscountBadge, Price } from '@/components/ui/Price'
import { Skeleton } from '@/components/ui/Skeleton'
import { Stars } from '@/components/ui/Stars'
import { useLang } from '@/hooks/useLang'
import { formatNumber, pick } from '@/lib/formatters'
import type { Product } from '@/lib/types'
import { cn } from '@/lib/utils'
import { cart } from '@/store/cartStore'
import { ui } from '@/store/uiStore'

export const CARD_SIZES =
  '(min-width: 1280px) 260px, (min-width: 1024px) 22vw, (min-width: 640px) 31vw, 46vw'

export function ProductCard({
  product,
  priority,
  className,
}: {
  product: Product
  priority?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const lang = useLang()
  const reduce = useReducedMotion()
  const [added, setAdded] = useState(false)
  const name = pick(product.title, lang)
  const soldOut = product.stock <= 0
  const needsOption = product.variants.length > 0
  const href = `/product/${product.slug}`

  const quickAdd = () => {
    cart.add(product, 1)
    setAdded(true)
    setTimeout(() => setAdded(false), 1400)
    toast.success(
      (tt) => (
        <span className="flex items-center gap-3">
          {t('product.added')}
          <button
            className="rounded-full px-2 py-1 font-semibold text-saffron-300 hover:bg-white/10"
            onClick={() => {
              toast.dismiss(tt.id)
              ui.open('cart')
            }}
          >
            {t('cart.viewCart')}
          </button>
        </span>
      ),
      { id: 'cart-add' },
    )
  }

  const quickClass =
    'absolute bottom-2.5 end-2.5 z-10 grid size-11 place-items-center rounded-full bg-surface text-ink shadow-card ring-1 ring-line transition-[background-color,color,transform,opacity] hover:bg-brand-600 hover:text-white active:scale-90 lg:translate-y-1 lg:opacity-0 lg:group-hover:translate-y-0 lg:group-hover:opacity-100 lg:focus-visible:translate-y-0 lg:focus-visible:opacity-100'

  return (
    <article className={cn('group relative flex flex-col', className)}>
      <div className="relative">
        <Link
          to={href}
          className="block overflow-hidden rounded-2xl"
          aria-label={name}
          tabIndex={-1}
        >
          <Img
            src={product.images[0]!}
            alt={name}
            sizes={CARD_SIZES}
            priority={priority}
            wrapperClassName="aspect-[4/5]"
            className="transition-transform duration-700 ease-out group-hover:scale-[1.03]"
          />
          {product.images[1] && (
            <Img
              src={product.images[1]}
              alt=""
              sizes={CARD_SIZES}
              wrapperClassName="!absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100 max-lg:hidden"
            />
          )}
          {soldOut && (
            <span className="absolute inset-0 grid place-items-center bg-surface/55">
              <span className="rounded-full bg-ink px-3 py-1.5 text-caption font-bold text-white">
                {t('product.soldOut')}
              </span>
            </span>
          )}
        </Link>
        <DiscountBadge percent={product.discountPercent} className="absolute start-2.5 top-2.5" />
        {!soldOut &&
          (needsOption ? (
            <Link
              to={href}
              aria-label={`${t('product.chooseOption')}: ${name}`}
              className={quickClass}
            >
              <Plus className="size-5" aria-hidden />
            </Link>
          ) : (
            <button
              type="button"
              onClick={quickAdd}
              aria-label={t('product.quickAdd', { name })}
              className={quickClass}
            >
              <m.span
                key={String(added)}
                initial={reduce ? false : { scale: 0.5, rotate: -45 }}
                animate={{ scale: 1, rotate: 0 }}
              >
                {added ? (
                  <Check className="size-5 text-mint-600" aria-hidden />
                ) : (
                  <Plus className="size-5" aria-hidden />
                )}
              </m.span>
            </button>
          ))}
      </div>
      <div className="flex flex-1 flex-col gap-1 px-0.5 pt-3">
        <h3 className="line-clamp-2 text-sm font-medium leading-snug text-ink sm:text-[0.95rem]">
          <Link
            to={href}
            className="after:absolute after:inset-0 after:content-[''] hover:text-brand-700 focus-visible:outline-none group-has-[a:focus-visible]:underline"
          >
            {name}
          </Link>
        </h3>
        {product.ratingCount > 0 && (
          <p className="flex items-center gap-1.5">
            <Stars value={product.ratingAvg} size={13} />
            <span className="tabular text-caption text-muted">
              ({formatNumber(product.ratingCount, lang)})
            </span>
          </p>
        )}
        <Price value={product.priceAfter} before={product.priceBefore} className="mt-auto pt-1" />
        {!soldOut && product.stock <= 5 && (
          <p className="text-caption font-semibold text-sale-600">
            {t('product.onlyLeft', { count: product.stock })}
          </p>
        )}
      </div>
    </article>
  )
}

export function ProductCardSkeleton() {
  return (
    <div aria-hidden className="flex flex-col">
      <Skeleton className="aspect-[4/5] rounded-2xl" />
      <Skeleton className="mt-3 h-4 w-11/12" />
      <Skeleton className="mt-2 h-3 w-1/2" />
      <Skeleton className="mt-3 h-5 w-2/5" />
    </div>
  )
}

export function ProductGrid({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-5',
        className,
      )}
    >
      {children}
    </div>
  )
}
