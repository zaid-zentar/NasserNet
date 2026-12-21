import { m, useReducedMotion } from 'framer-motion'
import { Check, Copy, PackageSearch } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router-dom'

import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { formatPrice, pick } from '@/lib/formatters'
import type { Order } from '@/lib/types'

import { LAST_ORDER_KEY } from '@/lib/orders'

function readOrder(code: string | undefined): Order | null {
  try {
    const o = JSON.parse(sessionStorage.getItem(LAST_ORDER_KEY) ?? 'null') as Order | null
    return o && o.publicCode === code ? o : null
  } catch {
    return null
  }
}

export default function OrderSuccessPage() {
  const { code } = useParams()
  const { t } = useTranslation()
  const lang = useLang()
  const reduce = useReducedMotion()
  const [copied, setCopied] = useState(false)
  const order = readOrder(code)
  useDocumentMeta(t('success.title'))
  const steps = t('success.steps', { returnObjects: true }) as unknown as string[]

  const copy = async () => {
    await navigator.clipboard?.writeText(code ?? '')
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <Container className="max-w-2xl py-10 sm:py-16">
      <div className="text-center">
        <m.div
          initial={reduce ? false : { scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 16 }}
          className="mx-auto grid size-24 place-items-center rounded-full bg-mint-600 text-paper"
        >
          <Check className="size-10" strokeWidth={2} aria-hidden />
        </m.div>
        <h1 className="mt-6 font-display text-h1">{t('success.title')}</h1>
        {order ? (
          <p className="mx-auto mt-3 max-w-md text-lg text-ink-2">
            {t('success.text', {
              name: order.customer.fullName.split(' ')[0],
              phone: order.customer.phone,
            })}
          </p>
        ) : (
          <p className="mx-auto mt-3 max-w-md text-muted">{t('success.missing')}</p>
        )}
      </div>

      <div className="mt-8 flex items-center justify-between gap-4 rounded-3xl border-2 border-dashed border-line-strong p-5">
        <div>
          <p className="text-sm text-muted">{t('success.code')}</p>
          <p className="tabular font-display text-h3" dir="ltr">
            {code}
          </p>
        </div>
        <button
          type="button"
          onClick={copy}
          className="inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ring-line hover:bg-mist"
        >
          {copied ? (
            <Check className="size-4 text-mint-600" aria-hidden />
          ) : (
            <Copy className="size-4" aria-hidden />
          )}
          <span aria-live="polite">{copied ? t('success.copied') : t('success.copy')}</span>
        </button>
      </div>

      {order && (
        <div className="mt-6 rounded-3xl bg-mist p-5">
          <ul className="flex flex-col gap-2 text-sm">
            {order.items.map((it) => (
              <li key={it.productId} className="flex justify-between gap-4">
                <span>
                  {it.qty} × {pick(it.title, lang)}
                </span>
                <span className="tabular font-medium">
                  {formatPrice(it.lineTotal ?? it.price * it.qty, lang)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between border-t border-line-strong/60 pt-3 font-semibold">
            <span>{t('cart.total')}</span>
            <span className="tabular">{formatPrice(order.total, lang)}</span>
          </p>
        </div>
      )}

      <section aria-labelledby="next-title" className="mt-8">
        <h2 id="next-title" className="font-display text-h3">
          {t('success.next')}
        </h2>
        <ol className="mt-4 flex flex-col gap-4">
          {steps.map((s, i) => (
            <li key={s} className="flex items-start gap-4">
              <span className="tabular grid size-8 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-paper">
                {i + 1}
              </span>
              <span className="pt-1">{s}</span>
            </li>
          ))}
        </ol>
      </section>

      <div className="mt-10 flex flex-col gap-3 sm:flex-row">
        <ButtonLink
          to={`/track?code=${code ?? ''}`}
          variant="secondary"
          size="lg"
          icon={<PackageSearch className="size-5" aria-hidden />}
          className="sm:flex-1"
        >
          {t('success.track')}
        </ButtonLink>
        <ButtonLink to="/shop" size="lg" className="sm:flex-1">
          {t('success.continue')}
        </ButtonLink>
      </div>
    </Container>
  )
}
