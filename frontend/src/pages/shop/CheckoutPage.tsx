import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { Banknote, Lock, MessageCircle, RotateCcw, ShoppingBag, Truck } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { z } from 'zod'

import { TotalsTable } from '@/components/cart/Summary'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Img } from '@/components/ui/Img'
import { EmptyState } from '@/components/ui/States'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { analyticsSessionId, track } from '@/lib/analytics'
import { api, errorMessage } from '@/lib/api'
import { CITIES } from '@/lib/cities'
import { formatPrice, normalizeMoroccanPhone, pick } from '@/lib/formatters'
import { orderAttribution } from '@/lib/attribution'
import { saveReceipt } from '@/lib/orders'
import { cart, cartLineTotal, useCartLines, useCartSubtotal } from '@/store/cartStore'

import { Breadcrumbs } from './Breadcrumbs'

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
  notes: z.string().max(300).optional(),
  /** Honeypot: hidden from people; bots fill it in and the backend refuses the order. */
  website: z.string().optional(),
})
type FormValues = z.infer<typeof schema>

export default function CheckoutPage() {
  const { t } = useTranslation()
  const lang = useLang()
  const navigate = useNavigate()
  const lines = useCartLines()
  const subtotal = useCartSubtotal()
  useDocumentMeta(t('checkout.title'))

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: { notes: '', website: '' },
  })

  useEffect(() => {
    if (lines.length) track('checkout_start')
    // Once per visit of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A second tap while the first is still on its way must not place a second
  // order: the mutation state updates a render later, so a ref guards it.
  const submitting = useRef(false)
  const place = useMutation({
    mutationFn: (v: FormValues) =>
      api.placeOrder({
        items: lines.map((l) => ({ productId: l.productId, qty: l.qty, variant: l.variant })),
        customer: {
          fullName: v.fullName.trim(),
          phone: normalizeMoroccanPhone(v.phone)!,
          city: v.city,
          address: v.address.trim(),
          notes: v.notes ?? '',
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
        items: lines.map((l) => ({
          productId: l.productId,
          title: l.title,
          qty: l.qty,
          lineTotal: cartLineTotal(l),
        })),
      })
      cart.clear()
      navigate(`/order/success/${placed.publicCode}`, { replace: true })
    },
  })

  if (lines.length === 0 && !place.isSuccess)
    return (
      <EmptyState
        className="py-24"
        icon={<ShoppingBag aria-hidden />}
        title={t('checkout.emptyTitle')}
        text={t('checkout.emptyText')}
        action={
          <ButtonLink to="/shop" size="lg">
            {t('cart.startShopping')}
          </ButtonLink>
        }
      />
    )

  const err = (k: keyof FormValues) => (errors[k] ? t(`checkout.errors.${k}`) : undefined)
  const failure = place.error ? errorMessage(t, place.error) : null

  return (
    <Container className="pt-4 pb-8 sm:pt-6">
      <Breadcrumbs
        items={[{ label: t('common.cart'), to: '/cart' }, { label: t('checkout.title') }]}
      />
      <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
        <h1 className="font-display text-h1">{t('checkout.title')}</h1>
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <Lock className="size-4" aria-hidden />
          {t('checkout.secure')}
        </p>
      </div>

      <form
        onSubmit={(e) =>
          void handleSubmit((v) => {
            if (submitting.current) return
            submitting.current = true
            place.mutate(v)
          })(e)
        }
        noValidate
        data-testid="checkout-form"
        className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-10"
      >
        <div className="flex flex-col gap-6">
          <section
            aria-labelledby="co-delivery"
            className="rounded-3xl border border-line p-5 sm:p-7"
          >
            <h2 id="co-delivery" className="mb-5 font-display text-h3">
              {t('checkout.delivery')}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('checkout.fullName')} error={err('fullName')}>
                {(p) => <Input {...p} {...register('fullName')} autoComplete="name" />}
              </Field>
              <Field
                label={t('checkout.phone')}
                hint={t('checkout.phoneHint')}
                error={err('phone')}
              >
                {(p) => (
                  <Input
                    {...p}
                    {...register('phone')}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="06 12 34 56 78"
                    dir="ltr"
                    className="text-start rtl:text-end"
                  />
                )}
              </Field>
              <Field label={t('checkout.city')} error={err('city')} className="sm:col-span-2">
                {(p) => (
                  <Select
                    {...p}
                    {...register('city')}
                    defaultValue=""
                    autoComplete="address-level2"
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
              <Field label={t('checkout.address')} error={err('address')} className="sm:col-span-2">
                {(p) => (
                  <Input
                    {...p}
                    {...register('address')}
                    autoComplete="street-address"
                    placeholder={t('checkout.addressPlaceholder')}
                  />
                )}
              </Field>
              <Field label={t('checkout.notes')} className="sm:col-span-2">
                {(p) => <Textarea {...p} {...register('notes')} rows={2} maxLength={300} />}
              </Field>
              {/* Honeypot: off-screen and skipped by keyboard and screen readers. */}
              <div aria-hidden="true" className="sr-only">
                <label>
                  Website
                  <input type="text" tabIndex={-1} autoComplete="off" {...register('website')} />
                </label>
              </div>
            </div>
          </section>

          <section aria-labelledby="co-pay" className="rounded-3xl border border-line p-5 sm:p-7">
            <h2 id="co-pay" className="mb-4 font-display text-h3">
              {t('checkout.payment')}
            </h2>
            <label className="flex cursor-pointer items-start gap-4 rounded-2xl border-2 border-mint-600 bg-mint-50 p-4">
              <input
                type="radio"
                name="payment"
                defaultChecked
                className="mt-1 size-5 accent-mint-600"
              />
              <span className="flex-1">
                <span className="flex items-center gap-2 font-semibold">
                  <Banknote className="size-5 text-mint-600" aria-hidden />
                  {t('checkout.codTitle')}
                </span>
                <span className="mt-1 block text-sm text-ink-2">{t('checkout.codText')}</span>
              </span>
            </label>
          </section>
        </div>

        <aside aria-labelledby="co-summary" className="lg:sticky lg:top-40 lg:self-start">
          <div className="flex flex-col gap-5 rounded-3xl bg-mist p-5 sm:p-7">
            <h2 id="co-summary" className="font-display text-h3">
              {t('checkout.summary')}
            </h2>
            <ul className="flex flex-col gap-3">
              {lines.map((l) => (
                <li key={l.key} className="flex items-center gap-3">
                  <span className="relative shrink-0">
                    <Img
                      src={l.image}
                      alt=""
                      sizes="56px"
                      wrapperClassName="aspect-[4/5] w-14 rounded-xl"
                    />
                    <span className="tabular absolute -end-2 -top-2 grid size-6 place-items-center rounded-full bg-ink text-caption font-semibold text-white">
                      {l.qty}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm font-medium">{pick(l.title, lang)}</span>
                    {l.variant && (
                      <span className="text-caption text-muted">
                        {[l.variant.size, l.variant.color].filter(Boolean).join(' / ')}
                      </span>
                    )}
                  </span>
                  <span className="tabular text-sm font-semibold">
                    {formatPrice(cartLineTotal(l), lang)}
                  </span>
                </li>
              ))}
            </ul>
            <TotalsTable subtotal={subtotal} />
            {failure && (
              <p
                role="alert"
                className="rounded-2xl bg-sale-50 p-3 text-sm font-medium text-danger"
              >
                {failure}
              </p>
            )}
            <div>
              <Button
                type="submit"
                size="xl"
                block
                loading={place.isPending}
                disabled={place.isPending}
                data-testid="place-order"
                className="h-16 text-lg"
              >
                {place.isPending ? t('checkout.confirming') : t('checkout.confirm')}
              </Button>
              <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-sm font-semibold text-mint-700">
                <Banknote className="size-4" aria-hidden />
                {t('checkout.payLater')}
              </p>
            </div>
            <p className="text-center text-caption text-muted">
              <Trans
                i18nKey="checkout.terms"
                components={{
                  terms: (
                    <Link to="/terms" className="underline underline-offset-2 hover:text-ink" />
                  ),
                }}
              />
            </p>
            <ul className="grid grid-cols-3 gap-2 border-t border-line-strong/60 pt-4 text-center text-caption text-ink-2">
              <li className="flex flex-col items-center gap-1">
                <Truck className="size-5 text-brand-600" aria-hidden />
                {t('trust.delivery.title')}
              </li>
              <li className="flex flex-col items-center gap-1">
                <RotateCcw className="size-5 text-brand-600" aria-hidden />
                {t('trust.returns.title')}
              </li>
              <li className="flex flex-col items-center gap-1">
                <MessageCircle className="size-5 text-brand-600" aria-hidden />
                {t('trust.support.title')}
              </li>
            </ul>
          </div>
        </aside>
      </form>
    </Container>
  )
}
