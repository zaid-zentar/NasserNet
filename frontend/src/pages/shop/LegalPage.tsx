import { useTranslation } from 'react-i18next'

import { Container } from '@/components/ui/Container'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useSettings } from '@/hooks/queries'
import { useLang } from '@/hooks/useLang'
import { formatDate } from '@/lib/formatters'
import type { BusinessInfo } from '@/lib/types'

import { Breadcrumbs } from './Breadcrumbs'

const UPDATED = '2026-12-01T00:00:00Z'

export default function LegalPage({ doc }: { doc: 'privacy' | 'terms' | 'returns' }) {
  const { t } = useTranslation()
  const lang = useLang()
  const { data: settings } = useSettings()
  const business = settings?.business
  const seller = (['legalName', 'address', 'ice', 'rc', 'email'] as (keyof BusinessInfo)[]).filter(
    (k) => business?.[k],
  )
  const title = t(`legal.${doc}.title`)
  useDocumentMeta(title)
  const sections = t(`legal.${doc}.sections`, { returnObjects: true }) as unknown as {
    h: string
    p: string
  }[]
  return (
    <Container className="py-8 sm:py-12">
      <Breadcrumbs items={[{ label: title }]} />
      <div className="mt-6 grid gap-10 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-labelledby="toc" className="hidden lg:block">
          <div className="sticky top-40">
            <p id="toc" className="mb-3 text-sm font-semibold">
              {t('legal.toc')}
            </p>
            <ol className="flex flex-col gap-1 border-s border-line">
              {sections.map((s, i) => (
                <li key={s.h}>
                  <a
                    href={`#s-${i}`}
                    className="-ms-px block border-s-2 border-transparent py-1.5 ps-4 text-sm text-muted hover:border-ink hover:text-ink"
                  >
                    {s.h}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </nav>
        <article className="max-w-prose">
          <h1 className="font-display text-h1">{title}</h1>
          <p className="mt-2 text-sm text-muted">
            {t('legal.updated', { date: formatDate(UPDATED, lang) })}
          </p>
          {sections.map((s, i) => (
            <section key={s.h} id={`s-${i}`} className="mt-8 scroll-mt-40">
              <h2 className="font-display text-h3">{s.h}</h2>
              <p className="mt-2 text-lg leading-relaxed text-ink-2">{s.p}</p>
            </section>
          ))}
          {business && seller.length > 0 && (
            <section className="mt-8 scroll-mt-40" data-testid="seller">
              <h2 className="font-display text-h3">{t('business.title')}</h2>
              <dl className="mt-2 text-lg leading-relaxed text-ink-2">
                {seller.map((k) => (
                  <div key={k} className="flex flex-wrap gap-x-2">
                    <dt className="text-muted">{t(`business.${k}`)}</dt>
                    <dd dir="auto">{business[k]}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </article>
      </div>
    </Container>
  )
}
