import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Hero } from '@/components/home/Hero'
import { TrustBar } from '@/components/layout/TrustBar'
import { ProductCard, ProductCardSkeleton, ProductGrid } from '@/components/product/ProductCard'
import { ProductRail } from '@/components/product/ProductRail'
import { RecentlyViewed } from '@/components/product/RecentlyViewed'
import { Container } from '@/components/ui/Container'
import { Img } from '@/components/ui/Img'
import { Skeleton } from '@/components/ui/Skeleton'
import { ErrorState } from '@/components/ui/States'
import { useCategories, useProducts } from '@/hooks/queries'
import { useMidnightCountdown } from '@/hooks/useCountdown'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { pick } from '@/lib/formatters'
import { cn } from '@/lib/utils'

/** A section head: a light serif title on the start side, one link on the end. */
function Head({ id, title, to }: { id: string; title: string; to?: string }) {
  const { t } = useTranslation()
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 sm:mb-12">
      <h2 id={id} className="font-display text-h2 text-ink">
        {title}
      </h2>
      {to && (
        <Link to={to} className="text-link text-sm sm:text-base">
          {t('common.viewAll')}
        </Link>
      )}
    </div>
  )
}

/*
 * The category wall: every department as a photograph, in a 4-column bento
 * (wide, square, square / square, square, wide / wide, wide). On phones it
 * is two columns with the first and the last tile across both.
 */
const wide = [0, 5, 6, 7]

function CategoryWall() {
  const { t } = useTranslation()
  const lang = useLang()
  const { data, isLoading, isError, refetch } = useCategories()
  return (
    <section aria-labelledby="cats-title">
      <Container>
        <Head id="cats-title" title={t('home.shopByCategory')} to="/shop" />
        {isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:auto-rows-[17rem] md:grid-cols-4 lg:auto-rows-[19rem] lg:gap-5">
            {isLoading &&
              Array.from({ length: 8 }, (_, i) => (
                <li
                  key={i}
                  className={cn(
                    'h-48 md:h-auto',
                    wide.includes(i) && 'md:col-span-2',
                    (i === 0 || i === 7) && 'max-md:col-span-2',
                  )}
                >
                  <Skeleton className="h-full rounded-3xl" />
                </li>
              ))}
            {data?.map((c, i) => (
              <li
                key={c.id}
                className={cn(
                  'h-48 sm:h-56 md:h-auto',
                  wide.includes(i) && 'md:col-span-2',
                  (i === 0 || i === 7) && 'max-md:col-span-2',
                )}
              >
                <Link
                  to={`/category/${c.slug}`}
                  className="group relative block h-full overflow-hidden rounded-3xl bg-paper-3"
                >
                  <Img
                    src={c.image}
                    alt=""
                    sizes={
                      wide.includes(i)
                        ? '(min-width: 768px) 50vw, 100vw'
                        : '(min-width: 768px) 25vw, 50vw'
                    }
                    wrapperClassName="photo !absolute inset-0"
                    className="transition-transform duration-[600ms] ease-[var(--ease-out-soft)] group-hover:scale-[1.04]"
                  />
                  <span
                    aria-hidden
                    className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-ink/60 via-ink/20 to-transparent"
                  />
                  <span className="absolute inset-x-0 bottom-0 p-4 sm:p-6">
                    <span className="block font-display text-[1.375rem] leading-tight text-paper sm:text-h3 lg:text-[1.875rem]">
                      {pick(c.name, lang)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Container>
    </section>
  )
}

function Countdown() {
  const { t } = useTranslation()
  const { h, m, s } = useMidnightCountdown()
  const pad = (n: number) => String(n).padStart(2, '0')
  const cells = [
    [pad(h), t('time.hours')],
    [pad(m), t('time.minutes')],
    [pad(s), t('time.seconds')],
  ] as const
  return (
    <div className="flex items-center gap-1.5" dir="ltr">
      <span className="sr-only">
        {t('home.flashEnds')} {h}:{pad(m)}:{pad(s)}
      </span>
      {cells.map(([v, label], i) => (
        <span key={label} className="flex items-center gap-1.5" aria-hidden>
          {i > 0 && <span className="text-subtle">:</span>}
          <span className="tabular grid h-10 min-w-11 place-items-center rounded-xl bg-surface px-2 text-lg font-medium text-ink shadow-xs">
            {v}
          </span>
        </span>
      ))}
    </div>
  )
}

function DailyDeals() {
  const { t } = useTranslation()
  const { data, isLoading, isError, refetch } = useProducts({
    onSale: true,
    inStock: true,
    sort: 'best_selling',
    pageSize: 10,
  })
  const items = data?.items.slice().sort((a, b) => b.discountPercent - a.discountPercent)
  return (
    <section aria-labelledby="flash-title" className="bg-paper-2 py-16 sm:py-24">
      <Container>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-5 sm:mb-12">
          <div>
            <h2 id="flash-title" className="font-display text-h2 text-ink">
              {t('home.flashDeals')}
            </h2>
            <p className="mt-3 text-ink-2">{t('home.flashHint')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-sm text-muted">{t('home.flashEnds')}</span>
            <Countdown />
            <Link to="/shop?sale=1" className="text-link ms-2 text-sm sm:text-base">
              {t('common.viewAll')}
            </Link>
          </div>
        </div>
        {isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : (
          <ProductRail products={items} loading={isLoading} label={t('home.flashDeals')} />
        )}
      </Container>
    </section>
  )
}

function BestSellers() {
  const { t } = useTranslation()
  const { data, isLoading, isError, refetch } = useProducts({
    sort: 'best_selling',
    featuredFirst: true,
    pageSize: 10,
  })
  const title = data?.items.some((p) => p.isFeatured) ? 'home.ourSelection' : 'home.bestSellers'
  return (
    <section aria-labelledby="best-title">
      <Container>
        <Head id="best-title" title={t(title)} to="/shop?sort=best_selling" />
        {isError ? (
          <ErrorState onRetry={() => void refetch()} />
        ) : (
          <ProductGrid>
            {isLoading
              ? Array.from({ length: 10 }, (_, i) => <ProductCardSkeleton key={i} />)
              : data?.items.map((p) => <ProductCard key={p.id} product={p} />)}
          </ProductGrid>
        )}
      </Container>
    </section>
  )
}

/** Two departments told as pictures: a wide one and a tall one, side by side. */
function Stories() {
  const { t } = useTranslation()
  const copy = t('home.banners', { returnObjects: true }) as unknown as {
    title: string
    text: string
    cta: string
  }[]
  const { data: categories } = useCategories()
  const stories = [
    { slug: 'beauty', image: 'local:photos/banner-beauty', frame: 'aspect-[4/3]' },
    {
      slug: 'bags',
      image: 'local:photos/banner-bags',
      frame: 'aspect-[4/3] md:aspect-[5/6]',
    },
  ]
  // The pictures sell two given categories: without both, they would lead nowhere.
  if (categories && !stories.every((s) => categories.some((c) => c.slug === s.slug))) return null
  return (
    <section>
      <Container className="grid items-end gap-x-8 gap-y-14 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-x-12">
        {stories.map((b, i) => (
          <Link key={b.slug} to={`/category/${b.slug}`} className="group block">
            <Img
              src={b.image}
              alt=""
              sizes={i === 0 ? '(min-width: 768px) 58vw, 100vw' : '(min-width: 768px) 42vw, 100vw'}
              wrapperClassName={cn('photo rounded-3xl', b.frame)}
              className="transition-transform duration-[600ms] ease-[var(--ease-out-soft)] group-hover:scale-[1.03]"
            />
            <h2 className="mt-6 font-display text-[clamp(1.625rem,1.2rem+1.4vw,2.5rem)] leading-tight text-ink">
              {copy[i]?.title}
            </h2>
            <p className="mt-2 max-w-md text-ink-2">{copy[i]?.text}</p>
            <span className="text-link mt-4 inline-block text-sm sm:text-base">{copy[i]?.cta}</span>
          </Link>
        ))}
      </Container>
    </section>
  )
}

function NewArrivals() {
  const { t } = useTranslation()
  const { data, isLoading } = useProducts({ sort: 'newest', pageSize: 10 })
  return (
    <section aria-labelledby="new-title">
      <Container>
        <Head id="new-title" title={t('home.newArrivals')} to="/shop?sort=newest" />
        <ProductRail products={data?.items} loading={isLoading} label={t('home.newArrivals')} />
      </Container>
    </section>
  )
}

export default function HomePage() {
  useDocumentMeta()
  return (
    <div className="flex flex-col gap-20 pb-8 sm:gap-28 lg:gap-32">
      <div>
        <Hero />
        <Container>
          <TrustBar />
        </Container>
      </div>
      <CategoryWall />
      <DailyDeals />
      <BestSellers />
      <Stories />
      <NewArrivals />
      <Container>
        <RecentlyViewed />
      </Container>
    </div>
  )
}
