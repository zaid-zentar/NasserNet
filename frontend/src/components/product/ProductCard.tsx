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
import { track } from '@/lib/analytics'
import { formatNumber, pick } from '@/lib/formatters'
import type { Product } from '@/lib/types'
import { cn } from '@/lib/utils'
import { cart } from '@/store/cartStore'
import { ui } from '@/store/uiStore'

import { WishlistButton } from './WishlistButton'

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
            className="rounded-full px-2 py-1 font-semibold underline underline-offset-4 hover:bg-paper-2"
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
    'absolute bottom-3 end-3 z-10 grid size-11 place-items-center rounded-full bg-surface text-ink shadow-sm transition-[background-color,color,transform,opacity] duration-300 ease-[var(--ease-out-soft)] hover:bg-ink hover:text-paper active:scale-90 lg:translate-y-1.5 lg:opacity-0 lg:group-hover:translate-y-0 lg:group-hover:opacity-100 lg:focus-visible:translate-y-0 lg:focus-visible:opacity-100'

  return (
    <article
      className={cn('group relative flex flex-col', className)}
      // Any link of the card opens the product: one product_click (with consent).
      onClickCapture={(e) => {
        if ((e.target as HTMLElement).closest('a')) track('product_click', product.id)
      }}
    >
      <div className="relative">
        <Link
          to={href}
          className="block overflow-hidden rounded-3xl bg-paper-2"
          aria-label={name}
          tabIndex={-1}
        >
          <Img
            src={product.images[0]!}
            alt={name}
            sizes={CARD_SIZES}
            priority={priority}
            wrapperClassName="aspect-[4/5]"
            className="transition-transform duration-[600ms] ease-[var(--ease-out-soft)] group-hover:scale-[1.03]"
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
            <span className="absolute inset-0 grid place-items-center bg-paper/60">
              <span className="rounded-full bg-surface px-3 py-1.5 text-caption font-medium text-ink shadow-xs">
                {t('product.soldOut')}
              </span>
            </span>
          )}
        </Link>
        <DiscountBadge percent={product.discountPercent} className="absolute start-3 top-3" />
        <WishlistButton productId={product.id} name={name} className="absolute end-3 top-3" />
        {!soldOut &&
          (needsOption ? (
            <Link
              to={href}
              aria-label={`${t('product.chooseOption')}: ${name}`}
              className={quickClass}
            >
              <Plus className="size-5" strokeWidth={1.5} aria-hidden />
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
                  <Plus className="size-5" strokeWidth={1.5} aria-hidden />
                )}
              </m.span>
            </button>
          ))}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-1 pt-4">
        <h3 className="line-clamp-2 text-sm leading-snug text-ink sm:text-[0.975rem]">
          <Link
            to={href}
            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-hover:underline group-hover:decoration-line-strong group-hover:underline-offset-4 group-has-[a:focus-visible]:underline"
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
          <p className="text-caption text-sale-600">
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
      <Skeleton className="aspect-[4/5] rounded-3xl" />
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
        'grid grid-cols-2 gap-x-3 gap-y-10 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-14 xl:grid-cols-5',
        className,
      )}
    >
      {children}
    </div>
  )
}
