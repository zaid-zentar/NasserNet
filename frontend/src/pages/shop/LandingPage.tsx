import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { m, useReducedMotion } from 'framer-motion'
import { Banknote, MessageCircle, PackageX, RotateCcw, Truck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { z } from 'zod'

import { Logo } from '@/components/layout/Logo'
import { Gallery } from '@/components/product/Gallery'
import { QuantityOffers } from '@/components/product/QuantityOffers'
import { Reviews } from '@/components/product/Reviews'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { Field, Input, Select } from '@/components/ui/Field'
import { Price } from '@/components/ui/Price'
import { Skeleton } from '@/components/ui/Skeleton'
import { Stars } from '@/components/ui/Stars'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useProduct, useSettings } from '@/hooks/queries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { analyticsSessionId } from '@/lib/analytics'
import { api, ApiError, errorMessage } from '@/lib/api'
import { orderAttribution } from '@/lib/attribution'
import { CITIES } from '@/lib/cities'
import { formatPrice, normalizeMoroccanPhone, pick } from '@/lib/formatters'
import { lineTotal } from '@/lib/offers'
import { saveReceipt } from '@/lib/orders'
import type { ProductVariant } from '@/lib/types'
import { cn } from '@/lib/utils'
import { whatsappLink } from '@/lib/whatsapp'
import { recentlyViewed } from '@/store/listStore'

const schema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3, 'fullName')
    .refine((v) => v.split(/\s+/).length >= 2, 'fullName'),
  phone: z.string().refine((v) => normalizeMoroccanPhone(v) !== null, 'phone'),
  city: z.string().min(1, 'city'),
  // Same minimum as the backend (CustomerInput.address).
  address: z.string().trim().min(10, 'address'),
  /** Honeypot: hidden from people, only bots fill it in. */
  website: z.string().optional(),
})
type FormValues = z.infer<typeof schema>

/**
 * Single-product page for ad campaigns (/lp/:slug?utm_source=…). No store
 * navigation to leak traffic: the product, its quantity offers, the cash on
 * delivery order form on the same screen, then proof (reviews) and a
 * sticky order button on phones. The visit's UTM tags go with the order.
 */
export default function LandingPage() {
  const { slug = '' } = useParams()
  const { t } = useTranslation()
  const lang = useLang()
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const { data: product, isLoading, isError, error, refetch } = useProduct(slug)
  const { data: settings } = useSettings()
  const [qty, setQty] = useState(1)
  const [variant, setVariant] = useState<ProductVariant | null>(null)
  const [variantError, setVariantError] = useState(false)
  // Callback ref: the form mounts only after the product loads.
  const [formEl, setFormEl] = useState<HTMLFormElement | null>(null)
  const [showBar, setShowBar] = useState(false)

  const name = product ? pick(product.title, lang) : undefined
  useDocumentMeta(name, product ? pick(product.description, lang) : undefined)

  useEffect(() => {
    if (product?.id) recentlyViewed.add(product.id)
  }, [product?.id])

  useEffect(() => {
    const el = formEl
    if (!el) return
    const io = new IntersectionObserver(([e]) => setShowBar(!e!.isIntersecting), {
      threshold: 0,
    })
    io.observe(el)
    return () => io.disconnect()
  }, [formEl])

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), mode: 'onTouched' })

  // A second tap while the first is on its way must not place a second order.
  const submitting = useRef(false)
  const place = useMutation({
    mutationFn: (v: FormValues) =>
      api.placeOrder({
        items: [{ productId: product!.id, qty, variant }],
        customer: {
          fullName: v.fullName.trim(),
          phone: normalizeMoroccanPhone(v.phone)!,
          city: v.city,
          address: v.address.trim(),
          notes: '',
        },
        lang,
        attribution: orderAttribution(),
        sessionId: analyticsSessionId(),
        website: v.website ?? '',
      }),
    onSettled: () => {
      submitting.current = false
    },
    onSuccess: (placed, v) => {
      saveReceipt({
        ...placed,
        customer: { fullName: v.fullName.trim(), phone: normalizeMoroccanPhone(v.phone)! },
        items: [
          {
            productId: product!.id,
            title: product!.title,
            qty,
            lineTotal: lineTotal(qty, product!.priceAfter, product!.quantityOffers),
          },
        ],
      })
      navigate(`/order/success/${placed.publicCode}`, { replace: true })
    },
  })

  const header = (
    <header className="border-b border-line bg-paper">
      <Container className="flex items-center justify-between py-3">
        <Logo />
        <a
          href={whatsappLink(settings?.whatsappNumber, name ?? '')}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm font-medium text-mint-700 hover:bg-mint-50"
        >
          <MessageCircle className="size-5" aria-hidden />
          <span className="max-sm:sr-only">{t('landing.help')}</span>
        </a>
      </Container>
    </header>
  )

  if (isLoading)
    return (
      <div className="min-h-dvh">
        {header}
        <Container className="grid gap-8 pt-6 lg:grid-cols-2">
          <Skeleton className="aspect-[4/5] rounded-3xl" />
          <div className="flex flex-col gap-4">
            <Skeleton className="h-10 w-4/5" />
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-72 w-full rounded-3xl" />
          </div>
        </Container>
      </div>
    )

  if (isError || !product)
    return (
      <div className="min-h-dvh">
        {header}
        {error instanceof ApiError && error.code === 'not_found' ? (
          <EmptyState
            icon={<PackageX aria-hidden />}
            title={t('product.notFound')}
            action={<ButtonLink to="/shop">{t('cart.continue')}</ButtonLink>}
          />
        ) : (
          <ErrorState error={error} onRetry={() => void refetch()} />
        )}
      </div>
    )

  const soldOut = product.stock <= 0
  const sizes = [...new Set(product.variants.map((v) => v.size).filter(Boolean))] as string[]
  const colors = [...new Set(product.variants.map((v) => v.color).filter(Boolean))] as string[]
  const options = sizes.length ? sizes : colors
  const subtotal = lineTotal(qty, product.priceAfter, product.quantityOffers)
  const threshold = settings?.freeDeliveryThreshold ?? 499
  const fee = settings?.deliveryFee ?? 35
  const delivery = subtotal >= threshold ? 0 : fee
  const err = (k: keyof FormValues) => (errors[k] ? t(`checkout.errors.${k}`) : undefined)
  const failure = place.error ? errorMessage(t, place.error) : null

  const submit = (v: FormValues) => {
    if (product.variants.length && !variant) {
      setVariantError(true)
      return
    }
    if (submitting.current) return
    submitting.current = true
    place.mutate(v)
  }

  const toForm = () =>
    formEl?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })

  return (
    <div className="flex min-h-dvh flex-col pb-24 lg:pb-0">
      {header}
      <main id="main" className="flex-1">
        <Container className="grid gap-6 pt-4 sm:pt-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
          <Gallery images={product.images} alt={name!} />

          <div className="flex flex-col gap-5">
            <div>
              <h1 className="font-display text-h1 text-balance">{name}</h1>
              {product.ratingCount > 0 && (
                <a
                  href="#reviews"
                  className="mt-2 inline-flex items-center gap-2 text-sm text-muted hover:text-ink"
                >
                  <Stars value={product.ratingAvg} size={16} />
                  <span className="underline underline-offset-2">
                    {t('product.reviews', { count: product.ratingCount })}
                  </span>
                </a>
              )}
              <Price
                value={product.priceAfter}
                before={product.priceBefore}
                size="lg"
                className="mt-4"
              />
              <p className="mt-3 max-w-prose text-ink-2">{pick(product.description, lang)}</p>
            </div>

            {soldOut ? (
              <p className="rounded-2xl bg-sale-50 p-4 font-semibold text-sale-700">
                {t('product.soldOut')}
              </p>
            ) : (
              <form
                ref={setFormEl}
                onSubmit={(e) => void handleSubmit(submit)(e)}
                noValidate
                aria-labelledby="lp-order"
                className="flex scroll-mt-4 flex-col gap-5 rounded-3xl border border-line bg-surface p-5 sm:p-7"
              >
                <h2 id="lp-order" className="font-display text-h3">
                  {t('landing.orderTitle')}
                </h2>

                {options.length > 0 && (
                  <fieldset>
                    <legend className="mb-2 text-sm font-semibold">
                      {sizes.length ? t('product.size') : t('product.color')}
                    </legend>
                    <div className="flex flex-wrap gap-2">
                      {options.map((o) => {
                        const v = product.variants.find((x) =>
                          sizes.length ? x.size === o : x.color === o,
                        )!
                        const on = sizes.length ? variant?.size === o : variant?.color === o
                        return (
                          <button
                            key={o}
                            type="button"
                            aria-pressed={on}
                            onClick={() => {
                              setVariant(v)
                              setVariantError(false)
                            }}
                            className={cn(
                              'min-w-12 rounded-full border px-4 py-2.5 text-sm font-semibold transition-colors',
                              on
                                ? 'border-ink bg-ink text-paper'
                                : 'border-line-strong hover:border-ink',
                            )}
                          >
                            {o}
                          </button>
                        )
                      })}
                    </div>
                    {variantError && (
                      <p role="alert" className="mt-2 text-sm font-semibold text-danger">
                        {t('product.selectSize')}
                      </p>
                    )}
                  </fieldset>
                )}

                <QuantityOffers product={product} qty={qty} onChange={setQty} />

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t('checkout.fullName')} error={err('fullName')}>
                    {(p) => (
                      <Input
                        {...p}
                        {...register('fullName')}
                        autoComplete="name"
                        className="h-12"
                      />
                    )}
                  </Field>
                  <Field label={t('checkout.phone')} error={err('phone')}>
                    {(p) => (
                      <Input
                        {...p}
                        {...register('phone')}
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="06 12 34 56 78"
                        dir="ltr"
                        className="h-12 text-start rtl:text-end"
                      />
                    )}
                  </Field>
                  <Field label={t('checkout.city')} error={err('city')}>
                    {(p) => (
                      <Select
                        {...p}
                        {...register('city')}
                        defaultValue=""
                        autoComplete="address-level2"
                        className="h-12"
                      >
                        <option value="" disabled>
                          {t('checkout.cityPlaceholder')}
                        </option>
                        {CITIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {lang === 'ar' ? c.ar : c.value}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field label={t('checkout.address')} error={err('address')}>
                    {(p) => (
                      <Input
                        {...p}
                        {...register('address')}
                        autoComplete="street-address"
                        className="h-12"
                      />
                    )}
                  </Field>
                  {/* Honeypot: off-screen and skipped by keyboard and screen readers. */}
                  <div aria-hidden="true" className="sr-only">
                    <label>
                      Website
                      <input
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        {...register('website')}
                      />
                    </label>
                  </div>
                </div>

                <dl className="flex flex-col gap-1.5 border-t border-line pt-4 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-muted">{t('offers.units', { count: qty })}</dt>
                    <dd className="tabular">{formatPrice(subtotal, lang)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">{t('cart.delivery')}</dt>
                    <dd className="tabular">
                      {delivery ? formatPrice(delivery, lang) : t('common.free')}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between pt-1 text-base">
                    <dt className="font-semibold">{t('product.total')}</dt>
                    <dd className="tabular font-display text-h3">
                      {formatPrice(subtotal + delivery, lang)}
                    </dd>
                  </div>
                </dl>

                {failure && (
                  <p role="alert" className="text-sm font-semibold text-danger">
                    {failure}
                  </p>
                )}
                <Button type="submit" size="xl" block loading={place.isPending}>
                  {t('landing.confirm')}
                </Button>
                <p className="flex items-center justify-center gap-2 text-sm font-medium text-mint-700">
                  <Banknote className="size-5" aria-hidden />
                  {t('checkout.payLater')}
                </p>
                <p className="text-center text-caption text-muted">
                  <Trans
                    i18nKey="checkout.terms"
                    components={{ terms: <Link to="/terms" className="underline" /> }}
                  />
                </p>
              </form>
            )}

            <ul className="grid gap-3 sm:grid-cols-3">
              {[
                { icon: Banknote, title: t('product.codTitle') },
                { icon: Truck, title: t('product.deliveryTitle') },
                { icon: RotateCcw, title: t('product.returnsTitle') },
              ].map(({ icon: Icon, title }) => (
                <li
                  key={title}
                  className="flex items-center gap-2 rounded-2xl bg-paper-2 px-3 py-3 text-sm font-medium"
                >
                  <Icon className="size-5 shrink-0 text-ink-2" strokeWidth={1.5} aria-hidden />
                  {title}
                </li>
              ))}
            </ul>
          </div>
        </Container>

        <Container className="mt-16 sm:mt-20">
          <section id="reviews" aria-labelledby="lp-reviews" className="scroll-mt-6">
            <h2 id="lp-reviews" className="mb-6 font-display text-h2">
              {t('product.reviewsTab')}
            </h2>
            <Reviews product={product} />
          </section>
        </Container>
      </main>

      <footer className="mt-16 border-t border-line bg-paper-2 py-6 text-caption text-muted">
        <Container className="flex flex-wrap items-center justify-between gap-3">
          <p>© {new Date().getFullYear()} NasserNet</p>
          <nav className="flex gap-4">
            <Link to="/terms" className="hover:text-ink">
              {t('footer.terms')}
            </Link>
            <Link to="/privacy" className="hover:text-ink">
              {t('footer.privacy')}
            </Link>
            <Link to="/returns" className="hover:text-ink">
              {t('footer.returns')}
            </Link>
          </nav>
        </Container>
      </footer>

      {!soldOut && (
        <m.div
          initial={false}
          animate={{ y: showBar ? 0 : '110%' }}
          transition={{ duration: reduce ? 0 : 0.25, ease: [0.22, 1, 0.36, 1] }}
          aria-hidden={!showBar}
          inert={!showBar}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
        >
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{name}</p>
              <Price value={product.priceAfter} before={product.priceBefore} size="sm" />
            </div>
            <Button size="lg" onClick={toForm}>
              {t('landing.orderNow')}
            </Button>
          </div>
        </m.div>
      )}
    </div>
  )
}
