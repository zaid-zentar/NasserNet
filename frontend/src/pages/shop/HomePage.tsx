import { Zap } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { HeroCarousel } from '@/components/home/HeroCarousel'
import { TrustBar } from '@/components/layout/TrustBar'
import { ProductCard, ProductCardSkeleton, ProductGrid } from '@/components/product/ProductCard'
import { ProductRail } from '@/components/product/ProductRail'
import { Container, SectionHeader } from '@/components/ui/Container'
import { Img } from '@/components/ui/Img'
import { Skeleton } from '@/components/ui/Skeleton'
import { ErrorState } from '@/components/ui/States'
import { useCategories, useProducts } from '@/hooks/queries'
import { useMidnightCountdown } from '@/hooks/useCountdown'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { pick } from '@/lib/formatters'
import { cn } from '@/lib/utils'

const tileTones = [
  'bg-brand-50',
  'bg-sale-50',
  'bg-mist',
  'bg-saffron-100',
  'bg-mint-50',
  'bg-sale-100',
  'bg-saffron-50',
  'bg-brand-100',
]

function CategoryTiles() {
  const { t } = useTranslation()
  const lang = useLang()
  const { data, isLoading, isError, refetch } = useCategories()
  if (isError) return <ErrorState onRetry={() => void refetch()} />
  return (
    <section aria-labelledby="cats-title">
      <SectionHeader
        id="cats-title"
        title={t('home.shopByCategory')}
        action={<ViewAll to="/shop" />}
      />
      <ul className="grid grid-cols-4 gap-x-2 gap-y-5 sm:gap-x-4 lg:grid-cols-8">
        {isLoading &&
          Array.from({ length: 8 }, (_, i) => (
            <li key={i} className="flex flex-col items-center gap-2">
              <Skeleton className="khatam aspect-square w-full" />
              <Skeleton className="h-3.5 w-3/4" />
            </li>
          ))}
        {data?.map((c, i) => (
          <li key={c.id}>
            <Link
              to={`/category/${c.slug}`}
              className="group flex flex-col items-center gap-2 text-center"
            >
              <span
                className={cn(
                  'khatam relative grid aspect-square w-full place-items-center transition-transform duration-300 group-hover:rotate-[22.5deg]',
                  tileTones[i % tileTones.length],
                )}
              >
                <Img
                  src={c.image}
                  alt=""
                  sizes="(min-width: 1024px) 140px, 22vw"
                  fit="contain"
                  wrapperClassName="h-[58%] w-[58%] transition-transform duration-300 group-hover:-rotate-[22.5deg] group-hover:scale-110"
                />
              </span>
              <span className="text-caption leading-tight font-semibold sm:text-sm">
                {pick(c.name, lang)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ViewAll({ to }: { to: string }) {
  const { t } = useTranslation()
  return (
    <Link
      to={to}
      className="inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold text-brand-700 ring-1 ring-line hover:bg-brand-50 hover:ring-brand-200"
    >
      {t('common.viewAll')}
    </Link>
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
    <div className="flex items-center gap-2" dir="ltr">
      <span className="sr-only">
        {t('home.flashEnds')} {h}:{pad(m)}:{pad(s)}
      </span>
      {cells.map(([v, label], i) => (
        <span key={label} className="flex items-center gap-2" aria-hidden>
          {i > 0 && <span className="font-bold text-ink/50">:</span>}
          <span className="tabular grid h-10 min-w-10 place-items-center rounded-xl bg-ink px-1.5 text-lg font-bold text-white">
            {v}
          </span>
        </span>
      ))}
    </div>
  )
}

function FlashDeals() {
  const { t } = useTranslation()
  const { data, isLoading, isError, refetch } = useProducts({
    onSale: true,
    inStock: true,
    sort: 'best_selling',
    pageSize: 10,
  })
  const items = data?.items.slice().sort((a, b) => b.discountPercent - a.discountPercent)
  return (
    <section aria-labelledby="flash-title" className="rounded-3xl bg-saffron-100 p-4 sm:p-6 lg:p-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <h2
            id="flash-title"
            className="flex items-center gap-2 font-display text-h2 font-bold tracking-tight"
          >
            <Zap className="size-7 fill-sale-600 text-sale-600" aria-hidden />
            {t('home.flashDeals')}
          </h2>
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-ink-2">{t('home.flashEnds')}</span>
            <Countdown />
          </div>
        </div>
        <ViewAll to="/shop?sale=1" />
      </div>
      {isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <ProductRail products={items} loading={isLoading} label={t('home.flashDeals')} />
      )}
      <p className="mt-3 text-sm text-ink-2">{t('home.flashHint')}</p>
    </section>
  )
}

function BestSellers() {
  const { t } = useTranslation()
  const { data, isLoading, isError, refetch } = useProducts({ sort: 'best_selling', pageSize: 10 })
  return (
    <section aria-labelledby="best-title">
      <SectionHeader
        id="best-title"
        title={t('home.bestSellers')}
        action={<ViewAll to="/shop?sort=best_selling" />}
      />
      {isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <ProductGrid>
          {isLoading
            ? Array.from({ length: 10 }, (_, i) => <ProductCardSkeleton key={i} />)
            : data?.items.map((p) => <ProductCard key={p.id} product={p} />)}
        </ProductGrid>
      )}
    </section>
  )
}

function Banners() {
  const { t } = useTranslation()
  const copy = t('home.banners', { returnObjects: true }) as unknown as {
    title: string
    text: string
    cta: string
  }[]
  const items = [
    {
      to: '/category/beauty',
      image: 'local:banners/banner-beauty',
      tone: 'bg-sale-100 text-ink',
      cta: 'bg-ink text-white hover:bg-ink-2',
    },
    {
      to: '/category/bags',
      image: 'local:banners/banner-bags',
      tone: 'bg-brand-900 text-white',
      cta: 'bg-saffron-400 text-ink hover:bg-saffron-300',
    },
  ]
  return (
    <section className="grid gap-4 md:grid-cols-2">
      {items.map((b, i) => (
        <Link
          key={b.to}
          to={b.to}
          className={cn(
            'group relative grid min-h-60 grid-cols-[1.2fr_1fr] items-center overflow-hidden rounded-3xl p-6 sm:p-8',
            b.tone,
          )}
        >
          <div className="relative z-10">
            <h2 className="font-display text-h2 font-bold tracking-tight text-balance">
              {copy[i]?.title}
            </h2>
            <p className="mt-2 text-sm opacity-80 sm:text-base">{copy[i]?.text}</p>
            <span
              className={cn(
                'mt-5 inline-flex h-11 items-center rounded-full px-5 text-sm font-bold transition-colors',
                b.cta,
              )}
            >
              {copy[i]?.cta}
            </span>
          </div>
          <Img
            src={b.image}
            alt=""
            sizes="(min-width: 768px) 20vw, 40vw"
            fit="contain"
            wrapperClassName="h-full max-h-64 transition-transform duration-500 group-hover:scale-105"
          />
        </Link>
      ))}
    </section>
  )
}

function NewArrivals() {
  const { t } = useTranslation()
  const { data, isLoading } = useProducts({ sort: 'newest', pageSize: 10 })
  return (
    <section aria-labelledby="new-title">
      <SectionHeader
        id="new-title"
        title={t('home.newArrivals')}
        action={<ViewAll to="/shop?sort=newest" />}
      />
      <ProductRail products={data?.items} loading={isLoading} label={t('home.newArrivals')} />
    </section>
  )
}

export default function HomePage() {
  useDocumentMeta()
  return (
    <Container className="flex flex-col gap-12 pt-4 sm:gap-16 sm:pt-6">
      <div className="flex flex-col gap-4">
        <HeroCarousel />
        <TrustBar />
      </div>
      <CategoryTiles />
      <FlashDeals />
      <BestSellers />
      <Banners />
      <NewArrivals />
    </Container>
  )
}
