import { useTranslation } from 'react-i18next'

import { TrustBar } from '@/components/layout/TrustBar'
import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { Img } from '@/components/ui/Img'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'

export default function AboutPage() {
  const { t } = useTranslation()
  useDocumentMeta(t('about.title'))
  const body = t('about.body', { returnObjects: true }) as unknown as string[]
  const stats = t('about.stats', { returnObjects: true }) as unknown as {
    value: string
    label: string
  }[]
  return (
    <Container className="py-10 sm:py-14">
      <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <h1 className="font-display text-h1 font-bold tracking-tight">{t('about.title')}</h1>
          <p className="mt-4 max-w-xl text-h3 leading-snug font-medium text-ink-2">
            {t('about.lead')}
          </p>
          {body.map((p) => (
            <p key={p} className="mt-4 max-w-prose text-muted">
              {p}
            </p>
          ))}
          <ButtonLink to="/shop" size="lg" className="mt-8">
            {t('cart.startShopping')}
          </ButtonLink>
        </div>
        <div className="relative isolate">
          <div aria-hidden className="khatam absolute inset-[6%] -z-10 bg-brand-50" />
          <Img
            src="local:hero/hero-home"
            alt=""
            sizes="(min-width: 1024px) 40vw, 90vw"
            fit="contain"
            wrapperClassName="mx-auto max-w-md"
          />
        </div>
      </div>
      <dl className="mt-14 grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-3xl bg-mist p-6">
            <dt className="text-sm text-muted">{s.label}</dt>
            <dd className="tabular mt-1 font-display text-h1 font-bold text-brand-700">
              {s.value}
            </dd>
          </div>
        ))}
      </dl>
      <TrustBar className="mt-10" />
    </Container>
  )
}
