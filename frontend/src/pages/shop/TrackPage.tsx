import { useMutation } from '@tanstack/react-query'
import { Check, MessageCircle, PackageSearch } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { Button, ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { Field, Input } from '@/components/ui/Field'
import { useSettings } from '@/hooks/queries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { api, ApiError, errorMessage } from '@/lib/api'
import { formatDate, formatPrice, pick } from '@/lib/formatters'
import type { OrderStatus } from '@/lib/types'
import { cn } from '@/lib/utils'
import { whatsappLink } from '@/lib/whatsapp'

const FLOW: OrderStatus[] = ['new', 'confirmed', 'shipped', 'out_for_delivery', 'delivered']

export default function TrackPage() {
  const { t } = useTranslation()
  const lang = useLang()
  const [params] = useSearchParams()
  const [code, setCode] = useState(params.get('code') ?? '')
  const [phone, setPhone] = useState('')
  useDocumentMeta(t('track.title'))
  const track = useMutation({ mutationFn: () => api.trackOrder(code, phone) })
  const order = track.data

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (code && phone) track.mutate()
  }

  const { data: settings } = useSettings()
  const step = order ? FLOW.indexOf(order.status) : -1

  // A data layer without tracking: the order code goes to the store on WhatsApp.
  if (!api.features.trackOrder)
    return (
      <Container className="max-w-3xl py-10 sm:py-14">
        <div className="flex items-start gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-paper-2 text-brand-600">
            <PackageSearch className="size-7" aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-h1">{t('track.title')}</h1>
            <p className="mt-2 text-muted">{t('track.byWhatsapp')}</p>
          </div>
        </div>
        <div className="mt-8 flex flex-col items-start gap-4 rounded-3xl border border-line p-5 sm:p-6">
          {code && (
            <p className="text-sm">
              {t('track.code')}:{' '}
              <span className="tabular font-semibold" dir="ltr">
                {code}
              </span>
            </p>
          )}
          <ButtonLink
            to={whatsappLink(
              settings?.whatsappNumber,
              t('track.whatsappText', { code: code || '…' }),
            )}
            target="_blank"
            rel="noreferrer"
            variant="whatsapp"
            icon={<MessageCircle className="size-5" aria-hidden />}
          >
            {t('common.chatOnWhatsapp')}
          </ButtonLink>
        </div>
      </Container>
    )

  return (
    <Container className="max-w-3xl py-10 sm:py-14">
      <div className="flex items-start gap-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-paper-2 text-brand-600">
          <PackageSearch className="size-7" aria-hidden />
        </span>
        <div>
          <h1 className="font-display text-h1">{t('track.title')}</h1>
          <p className="mt-2 text-muted">{t('track.text')}</p>
        </div>
      </div>

      <form
        onSubmit={submit}
        className="mt-8 grid gap-4 rounded-3xl border border-line p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end sm:p-6"
      >
        <Field label={t('track.code')}>
          {(p) => (
            <Input
              {...p}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t('track.codePlaceholder')}
              dir="ltr"
              required
            />
          )}
        </Field>
        <Field label={t('track.phone')}>
          {(p) => (
            <Input
              {...p}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              type="tel"
              inputMode="tel"
              placeholder="06 12 34 56 78"
              dir="ltr"
              required
            />
          )}
        </Field>
        <Button type="submit" size="lg" loading={track.isPending}>
          {t('track.submit')}
        </Button>
      </form>

      {track.isError && (
        <p role="alert" className="mt-6 rounded-2xl bg-sale-50 p-4 font-medium text-danger">
          {track.error instanceof ApiError && track.error.code === 'not_found'
            ? t('track.notFound')
            : errorMessage(t, track.error)}
        </p>
      )}

      {order && (
        <section aria-live="polite" className="mt-8 rounded-3xl border border-line p-5 sm:p-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="tabular font-display text-h3" dir="ltr">
              {order.publicCode}
            </p>
            <p className="text-sm text-muted">
              {t('track.placed', { date: formatDate(order.createdAt, lang) })}
            </p>
          </div>

          {step >= 0 ? (
            <ol className="mt-6 grid grid-cols-5 gap-1 sm:gap-2">
              {FLOW.map((s, i) => (
                <li key={s} className="flex flex-col items-center gap-2 text-center">
                  <span className="relative flex w-full items-center">
                    <span
                      className={cn(
                        'h-1 flex-1 rounded-full',
                        i === 0 ? 'opacity-0' : i <= step ? 'bg-mint-600' : 'bg-line',
                      )}
                    />
                    <span
                      className={cn(
                        'grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold',
                        i <= step ? 'bg-mint-600 text-white' : 'bg-line text-muted',
                      )}
                    >
                      {i <= step ? <Check className="size-4" aria-hidden /> : i + 1}
                    </span>
                    <span
                      className={cn(
                        'h-1 flex-1 rounded-full',
                        i === FLOW.length - 1 ? 'opacity-0' : i < step ? 'bg-mint-600' : 'bg-line',
                      )}
                    />
                  </span>
                  <span
                    className={cn(
                      'text-caption font-semibold sm:text-sm',
                      i === step ? 'text-ink' : 'text-muted',
                    )}
                    aria-current={i === step ? 'step' : undefined}
                  >
                    {t(`track.status.${s}`)}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <div className="mt-6 rounded-2xl bg-saffron-100 p-4">
              <p className="font-semibold">{t(`track.status.${order.status}`)}</p>
              <p className="mt-1 text-sm text-ink-2">{t(`track.statusHelp.${order.status}`)}</p>
            </div>
          )}

          <h2 className="mt-8 mb-3 font-semibold">{t('track.items')}</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {order.items.map((it, i) => (
              <li key={i} className="flex justify-between gap-4">
                <span>
                  {it.qty} × {pick(it.title, lang)}
                </span>
                <span className="tabular">
                  {formatPrice(it.lineTotal ?? it.price * it.qty, lang)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between border-t border-line pt-3 font-semibold">
            <span>{t('cart.total')}</span>
            <span className="tabular">{formatPrice(order.total, lang)}</span>
          </p>
        </section>
      )}
    </Container>
  )
}
