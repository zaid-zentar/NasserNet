import { useTranslation } from 'react-i18next'

import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { Img } from '@/components/ui/Img'

type Lead = { title: string; text: string; cta: string; secondary: string; caption: string }

/**
 * The first screen: one line about the store, its two ways in, and a
 * photograph of the souk hung as a matted print. The photograph is a stand-in
 * from Wikimedia Commons (credited in the footer); swap
 * scripts/images/photos-src for your own and run `npm run photos`.
 */
export function Hero() {
  const { t } = useTranslation()
  const lead = t('home.lead', { returnObjects: true }) as unknown as Lead

  return (
    <section aria-labelledby="hero-title" className="relative">
      <Container className="grid items-center gap-y-10 gap-x-16 py-10 sm:py-14 lg:min-h-[calc(100dvh-9.5rem)] lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:py-12">
        <div className="rise max-w-2xl">
          <h1 id="hero-title" className="font-display text-display text-ink">
            {lead.title}
          </h1>
          <p className="mt-6 max-w-md text-lead text-ink-2">{lead.text}</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <ButtonLink to="/shop" size="xl">
              {lead.cta}
            </ButtonLink>
            <ButtonLink to="/shop?sale=1" size="xl" variant="secondary">
              {lead.secondary}
            </ButtonLink>
          </div>
        </div>
        <figure className="mx-auto w-full max-w-[33rem] lg:me-0">
          <div className="print">
            <Img
              src="local:photos/hero-souk-lanterns"
              alt={lead.caption}
              sizes="(min-width: 1024px) 33rem, 92vw"
              priority
              wrapperClassName="photo aspect-[5/6] rounded-[calc(var(--radius-2xl)-0.375rem)]"
            />
          </div>
          <figcaption className="mt-3 px-1 text-caption text-muted">{lead.caption}</figcaption>
        </figure>
      </Container>
    </section>
  )
}
