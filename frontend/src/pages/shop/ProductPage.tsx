import { useQuery } from '@tanstack/react-query'
import { m, useReducedMotion } from 'framer-motion'
import {
  Banknote,
  BadgeCheck,
  MessageCircle,
  PackageX,
  RotateCcw,
  ShoppingBag,
  Truck,
} from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router-dom'

import { whatsappLink } from '@/lib/whatsapp'
import { Gallery } from '@/components/product/Gallery'
import { ProductRail } from '@/components/product/ProductRail'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Container, SectionHeader } from '@/components/ui/Container'
import { DiscountBadge, Price } from '@/components/ui/Price'
import { Quantity } from '@/components/ui/Quantity'
import { Skeleton } from '@/components/ui/Skeleton'
import { Stars } from '@/components/ui/Stars'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useCategories, useProduct, useReviews, useSettings } from '@/hooks/queries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { api, ApiError } from '@/lib/api'
import { formatDate, formatNumber, formatPrice, pick } from '@/lib/formatters'
import type { Product, ProductVariant } from '@/lib/types'
import { cn } from '@/lib/utils'
import { cart } from '@/store/cartStore'
import { ui } from '@/store/uiStore'

import { Breadcrumbs } from './Breadcrumbs'

function ProductSkeleton() {
  return (
    <Container className="pt-6">
      <Skeleton className="h-4 w-64" />
      <div className="mt-6 grid gap-8 lg:grid-cols-[1.15fr_1fr]">
        <Skeleton className="aspect-[4/5] rounded-3xl" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-9 w-4/5" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-14 w-full rounded-full" />
        </div>
      </div>
    </Container>
  )
}

function ReviewsBlock({ product }: { product: Product }) {
  const { t } = useTranslation()
  const lang = useLang()
  const { data: reviews, isLoading } = useReviews(product.id)
  const dist = [5, 4, 3, 2, 1].map((star) => {
    // Distribution from the approved reviews, scaled to the product's total count.
    const n = reviews?.filter((r) => r.rating === star).length ?? 0
    const share = reviews?.length ? n / reviews.length : 0
    return { star, share }
  })
  return (
    <div className="grid gap-8 md:grid-cols-[18rem_1fr]">
      <div>
        <p className="tabular font-display text-[3.5rem] leading-none font-bold">
          {product.ratingAvg.toFixed(1)}
        </p>
        <Stars value={product.ratingAvg} size={20} className="mt-2" />
        <p className="mt-1 text-sm text-muted">
          {t('product.basedOn', { count: product.ratingCount })}
        </p>
        <ul className="mt-5 flex flex-col gap-2">
          {dist.map(({ star, share }) => (
            <li key={star} className="flex items-center gap-3 text-sm">
              <span className="tabular w-16 shrink-0 text-muted">
                {t('product.stars', { count: star })}
              </span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-line" aria-hidden>
                <span
                  className="block h-full rounded-full bg-saffron-400"
                  style={{ width: `${share * 100}%` }}
                />
              </span>
              <span className="tabular w-10 shrink-0 text-end text-muted">
                {Math.round(share * 100)}%
              </span>
            </li>
          ))}
        </ul>
      </div>
      <ul className="flex flex-col divide-y divide-line">
        {isLoading &&
          Array.from({ length: 3 }, (_, i) => (
            <li key={i} className="py-4">
              <Skeleton className="h-16 w-full" />
            </li>
          ))}
        {reviews?.length === 0 && <li className="py-4 text-muted">{t('product.noReviews')}</li>}
        {reviews?.map((r) => (
          <li key={r.id} className="py-5 first:pt-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span
                className="grid size-9 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700"
                aria-hidden
              >
                {r.authorName.charAt(0)}
              </span>
              <span className="font-semibold">{r.authorName}</span>
              <Stars value={r.rating} />
              <span className="text-caption text-muted">{formatDate(r.createdAt, lang)}</span>
            </div>
            <p className="mt-2 max-w-prose" dir="auto">
              {r.comment}
            </p>
            <p className="mt-1.5 inline-flex items-center gap-1 text-caption font-medium text-mint-700">
              <BadgeCheck className="size-3.5" aria-hidden />
              {t('product.verified')}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Tabs({ product }: { product: Product }) {
  const { t } = useTranslation()
  const lang = useLang()
  const id = useId()
  const [tab, setTab] = useState(0)
  const details = t('product.detailsText', { returnObjects: true }) as unknown as string[]
  const tabs = [
    t('product.description'),
    t('product.details'),
    `${t('product.reviewsTab')} (${formatNumber(product.ratingCount, lang)})`,
  ]
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: React.KeyboardEvent) => {
    const rtl = document.documentElement.dir === 'rtl'
    const delta =
      e.key === 'ArrowRight' ? (rtl ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0
    if (!delta) return
    const next = (tab + delta + tabs.length) % tabs.length
    setTab(next)
    refs.current[next]?.focus()
  }
  return (
    <section id="details" className="scroll-mt-40">
      <div
        role="tablist"
        aria-label={t('product.description')}
        className="scrollbar-none flex gap-1 overflow-x-auto border-b border-line"
        onKeyDown={onKey}
      >
        {tabs.map((label, i) => (
          <button
            key={label}
            ref={(el) => {
              refs.current[i] = el
            }}
            role="tab"
            id={`${id}-tab-${i}`}
            aria-selected={tab === i}
            aria-controls={`${id}-panel-${i}`}
            tabIndex={tab === i ? 0 : -1}
            onClick={() => setTab(i)}
            className={cn(
              'relative h-12 shrink-0 px-4 text-sm font-semibold transition-colors sm:text-base',
              tab === i ? 'text-ink' : 'text-muted hover:text-ink',
            )}
          >
            {label}
            {tab === i && (
              <m.span
                layoutId={`${id}-ink`}
                className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-ink"
              />
            )}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel-${tab}`}
        aria-labelledby={`${id}-tab-${tab}`}
        tabIndex={0}
        className="py-6 focus-visible:outline-offset-4"
      >
        {tab === 0 && (
          <p className="max-w-prose text-lg leading-relaxed text-ink-2">
            {pick(product.description, lang)}
          </p>
        )}
        {tab === 1 && (
          <ul className="flex max-w-prose list-disc flex-col gap-2 ps-5 marker:text-brand-600">
            {details.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        )}
        {tab === 2 && <ReviewsBlock product={product} />}
      </div>
    </section>
  )
}

export default function ProductPage() {
  const { slug = '' } = useParams()
  const { t } = useTranslation()
  const lang = useLang()
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const { data: product, isLoading, isError, error, refetch } = useProduct(slug)
  const { data: categories } = useCategories()
  const { data: settings } = useSettings()
  const { data: related, isLoading: relatedLoading } = useQuery({
    queryKey: ['related', product?.id],
    queryFn: () => api.getRelated(product!),
    enabled: !!product,
  })
  const [qty, setQty] = useState(1)
  const [variant, setVariant] = useState<ProductVariant | null>(null)
  const [variantError, setVariantError] = useState(false)
  const buyBox = useRef<HTMLDivElement>(null)
  const [showBar, setShowBar] = useState(false)

  const name = product ? pick(product.title, lang) : undefined
  useDocumentMeta(name, product ? pick(product.description, lang) : undefined)

  const [shownSlug, setShownSlug] = useState(slug)
  if (shownSlug !== slug) {
    setShownSlug(slug)
    setQty(1)
    setVariant(null)
    setVariantError(false)
  }

  // Mobile action bar appears once the main buttons scroll out of view.
  useEffect(() => {
    const el = buyBox.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => setShowBar(!e!.isIntersecting && e!.boundingClientRect.top < 0),
      { threshold: 0 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [product])

  if (isLoading) return <ProductSkeleton />
  if (isError || !product) {
    if (error instanceof ApiError && error.code === 'not_found')
      return (
        <EmptyState
          icon={<PackageX aria-hidden />}
          title={t('product.notFound')}
          action={<ButtonLink to="/shop">{t('cart.continue')}</ButtonLink>}
        />
      )
    return <ErrorState error={error} onRetry={() => void refetch()} />
  }

  const category = categories?.find((c) => c.id === product.categoryId)
  const soldOut = product.stock <= 0
  const sizes = [...new Set(product.variants.map((v) => v.size).filter(Boolean))] as string[]
  const colors = [...new Set(product.variants.map((v) => v.color).filter(Boolean))] as string[]
  const needsVariant = product.variants.length > 0

  const add = (thenCheckout: boolean) => {
    if (needsVariant && !variant) {
      setVariantError(true)
      document
        .getElementById('variant-group')
        ?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
      return
    }
    cart.add(product, qty, variant)
    if (thenCheckout) navigate('/checkout')
    else {
      toast.success(t('product.added'), { id: 'cart-add' })
      ui.open('cart')
    }
  }

  const choose = (v: ProductVariant) => {
    setVariant(v)
    setVariantError(false)
  }

  const optionBtn = (selected: boolean) =>
    cn(
      'min-w-12 rounded-full border px-4 py-2.5 text-sm font-semibold transition-colors',
      selected ? 'border-ink bg-ink text-white' : 'border-line-strong hover:border-ink',
    )

  return (
    <>
      <Container className="pt-4 sm:pt-6">
        <Breadcrumbs
          items={[
            { label: t('common.shop'), to: '/shop' },
            ...(category
              ? [{ label: pick(category.name, lang), to: `/category/${category.slug}` }]
              : []),
            { label: name! },
          ]}
        />
        <div className="mt-4 grid gap-6 sm:mt-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-12">
          <Gallery images={product.images} alt={name!} />

          <div className="lg:sticky lg:top-40 lg:self-start">
            <div className="flex flex-wrap items-center gap-2">
              <DiscountBadge percent={product.discountPercent} />
              {product.soldCount > 100 && (
                <span className="rounded-full bg-saffron-100 px-2.5 py-1 text-caption font-semibold text-saffron-700">
                  {t('product.sold', { count: product.soldCount })}
                </span>
              )}
            </div>
            <h1 className="mt-3 font-display text-h1 font-bold tracking-tight text-balance">
              {name}
            </h1>
            {product.ratingCount > 0 && (
              <a
                href="#details"
                className="mt-2 inline-flex items-center gap-2 text-sm text-muted hover:text-ink"
              >
                <Stars value={product.ratingAvg} size={16} />
                <span className="tabular font-semibold text-ink">
                  {product.ratingAvg.toFixed(1)}
                </span>
                <span className="underline underline-offset-2">
                  {t('product.reviews', { count: product.ratingCount })}
                </span>
              </a>
            )}

            <div className="mt-5 flex flex-wrap items-end gap-x-4 gap-y-1">
              <Price value={product.priceAfter} before={product.priceBefore} size="lg" />
              {product.priceBefore > product.priceAfter && (
                <span className="text-sm font-semibold text-mint-700">
                  {t('product.save', {
                    amount: formatPrice(product.priceBefore - product.priceAfter, lang),
                  })}
                </span>
              )}
            </div>
            <p
              className={cn(
                'mt-2 text-sm font-semibold',
                soldOut ? 'text-danger' : product.stock <= 5 ? 'text-sale-600' : 'text-mint-700',
              )}
            >
              {soldOut
                ? t('product.soldOut')
                : product.stock <= 5
                  ? t('product.onlyLeft', { count: product.stock })
                  : t('product.inStock')}
            </p>

            {needsVariant && (
              <div id="variant-group" className="mt-6 flex flex-col gap-4">
                {sizes.length > 0 && (
                  <fieldset>
                    <legend className="mb-2 text-sm font-bold">
                      {t('product.size')}
                      {variant?.size && (
                        <span className="ms-2 font-medium text-muted">{variant.size}</span>
                      )}
                    </legend>
                    <div className="flex flex-wrap gap-2">
                      {sizes.map((s) => {
                        const v = product.variants.find((x) => x.size === s)!
                        return (
                          <button
                            key={s}
                            type="button"
                            aria-pressed={variant?.size === s}
                            onClick={() => choose(v)}
                            className={optionBtn(variant?.size === s)}
                          >
                            {s}
                          </button>
                        )
                      })}
                    </div>
                  </fieldset>
                )}
                {colors.length > 0 && sizes.length === 0 && (
                  <fieldset>
                    <legend className="mb-2 text-sm font-bold">{t('product.color')}</legend>
                    <div className="flex flex-wrap gap-2">
                      {colors.map((c) => {
                        const v = product.variants.find((x) => x.color === c)!
                        return (
                          <button
                            key={c}
                            type="button"
                            aria-pressed={variant?.color === c}
                            onClick={() => choose(v)}
                            className={optionBtn(variant?.color === c)}
                          >
                            {c}
                          </button>
                        )
                      })}
                    </div>
                  </fieldset>
                )}
                {variantError && (
                  <p role="alert" className="text-sm font-semibold text-danger">
                    {t('product.selectSize')}
                  </p>
                )}
              </div>
            )}

            <div ref={buyBox} className="mt-6 flex flex-col gap-3">
              <div className="flex items-stretch gap-3">
                <Quantity value={qty} max={Math.max(1, product.stock)} onChange={setQty} />
                <Button
                  size="xl"
                  variant="dark"
                  className="flex-1"
                  disabled={soldOut}
                  onClick={() => add(false)}
                  icon={<ShoppingBag className="size-5" aria-hidden />}
                >
                  {t('product.addToCart')}
                </Button>
              </div>
              <Button size="xl" block disabled={soldOut} onClick={() => add(true)}>
                {t('product.buyNow')}
              </Button>
              <a
                href={whatsappLink(
                  settings?.whatsappNumber,
                  `${name} (${formatPrice(product.priceAfter, lang)}) ${window.location.href}`,
                )}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold text-mint-700 hover:bg-mint-50"
              >
                <MessageCircle className="size-5" aria-hidden />
                {t('common.orderOnWhatsapp')}
              </a>
            </div>

            <ul className="mt-6 flex flex-col divide-y divide-line rounded-2xl border border-line">
              <li className="flex gap-3 p-4">
                <Banknote className="mt-0.5 size-6 shrink-0 text-mint-600" aria-hidden />
                <div>
                  <p className="font-bold">{t('product.codTitle')}</p>
                  <p className="text-sm text-muted">{t('product.codText')}</p>
                </div>
              </li>
              <li className="flex gap-3 p-4">
                <Truck className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden />
                <div>
                  <p className="font-bold">{t('product.deliveryTitle')}</p>
                  <p className="text-sm text-muted">
                    {t('product.deliveryText', {
                      fee: formatPrice(settings?.deliveryFee ?? 35, lang),
                      threshold: formatPrice(settings?.freeDeliveryThreshold ?? 499, lang),
                    })}
                  </p>
                </div>
              </li>
              <li className="flex gap-3 p-4">
                <RotateCcw className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden />
                <div>
                  <p className="font-bold">{t('product.returnsTitle')}</p>
                  <p className="text-sm text-muted">{t('product.returnsText')}</p>
                </div>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 lg:mt-16">
          <Tabs product={product} />
        </div>

        <section aria-labelledby="related-title" className="mt-12">
          <SectionHeader id="related-title" title={t('product.related')} />
          <ProductRail products={related} loading={relatedLoading} label={t('product.related')} />
        </section>
      </Container>

      {/* Mobile sticky action bar */}
      <m.div
        initial={false}
        animate={{ y: showBar ? 0 : '110%' }}
        transition={{ duration: reduce ? 0 : 0.25, ease: [0.22, 1, 0.36, 1] }}
        aria-hidden={!showBar}
        className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:hidden"
        inert={!showBar}
      >
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{name}</p>
            <Price value={product.priceAfter} before={product.priceBefore} size="sm" />
          </div>
          <Button size="lg" disabled={soldOut} onClick={() => add(false)}>
            {t('product.addToCart')}
          </Button>
        </div>
      </m.div>
    </>
  )
}
