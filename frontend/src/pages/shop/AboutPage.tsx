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
      <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-20">
        <div>
          <h1 className="font-display text-h1">{t('about.title')}</h1>
          <p className="mt-6 max-w-xl text-lead text-ink-2">{t('about.lead')}</p>
          {body.map((p) => (
            <p key={p} className="mt-4 max-w-prose text-ink-2">
              {p}
            </p>
          ))}
          <ButtonLink to="/shop" size="xl" className="mt-10">
            {t('cart.startShopping')}
          </ButtonLink>
        </div>
        <figure className="mx-auto w-full max-w-md lg:me-0">
          <div className="print">
            <Img
              src="local:photos/category-bags"
              alt=""
              sizes="(min-width: 1024px) 28rem, 90vw"
              wrapperClassName="photo aspect-[4/5] rounded-[calc(var(--radius-2xl)-0.375rem)]"
            />
          </div>
        </figure>
      </div>
      <dl className="mt-20 grid gap-x-10 gap-y-8 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="border-t border-ink pt-5">
            <dt className="text-sm text-muted">{s.label}</dt>
            <dd className="tabular mt-1 font-display text-h1 text-ink">{s.value}</dd>
          </div>
        ))}
      </dl>
      <TrustBar className="mt-16" />
    </Container>
  )
}
