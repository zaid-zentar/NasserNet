import { ChevronLeft, ChevronRight, SearchX, SlidersHorizontal, X } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { ProductCard, ProductCardSkeleton, ProductGrid } from '@/components/product/ProductCard'
import { Button } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { Checkbox, Input, Select } from '@/components/ui/Field'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { Stars } from '@/components/ui/Stars'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useCategories, useProducts } from '@/hooks/queries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import type { ProductQuery } from '@/lib/api'
import { formatPrice, pick } from '@/lib/formatters'
import type { ProductSort } from '@/lib/types'
import { cn } from '@/lib/utils'

import { Breadcrumbs } from './Breadcrumbs'

const SORTS: ProductSort[] = ['newest', 'best_selling', 'price_asc', 'price_desc']
const PAGE_SIZE = 12

function useShopQuery() {
  const { slug } = useParams()
  const [params, setParams] = useSearchParams()
  const num = (k: string) => {
    const v = params.get(k)
    return v && !Number.isNaN(Number(v)) ? Number(v) : undefined
  }
  const query: ProductQuery = {
    category: slug ?? params.get('category') ?? undefined,
    q: params.get('q') ?? undefined,
    sort: (SORTS.includes(params.get('sort') as ProductSort)
      ? params.get('sort')
      : 'newest') as ProductSort,
    minPrice: num('min'),
    maxPrice: num('max'),
    onSale: params.get('sale') === '1' || undefined,
    inStock: params.get('stock') === '1' || undefined,
    minRating: num('rating'),
    page: num('page') ?? 1,
    pageSize: PAGE_SIZE,
  }
  const update = (patch: Record<string, string | undefined>, keepPage = false) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === '') next.delete(k)
      else next.set(k, v)
    }
    if (!keepPage) next.delete('page')
    setParams(next, { replace: !('page' in patch) })
  }
  return { query, update, slug, params }
}

function Filters({
  query,
  update,
  priceRange,
}: {
  query: ProductQuery
  update: ReturnType<typeof useShopQuery>['update']
  priceRange?: [number, number]
}) {
  const { t } = useTranslation()
  const lang = useLang()
  const { data: categories } = useCategories()
  const [min, setMin] = useState(query.minPrice?.toString() ?? '')
  const [max, setMax] = useState(query.maxPrice?.toString() ?? '')
  const priceKey = `${query.minPrice ?? ''}-${query.maxPrice ?? ''}`
  const [lastPriceKey, setLastPriceKey] = useState(priceKey)
  if (lastPriceKey !== priceKey) {
    setLastPriceKey(priceKey)
    setMin(query.minPrice?.toString() ?? '')
    setMax(query.maxPrice?.toString() ?? '')
  }

  const applyPrice = (e: FormEvent) => {
    e.preventDefault()
    update({ min: min || undefined, max: max || undefined })
  }
  const group = 'border-b border-line pb-5'
  const heading = 'mb-3 text-sm font-bold'

  return (
    <div className="flex flex-col gap-5">
      <fieldset className={group}>
        <legend className={heading}>{t('shop.category')}</legend>
        <ul className="flex flex-col">
          <li>
            <Link
              to={{ pathname: '/shop', search: query.q ? `?q=${encodeURIComponent(query.q)}` : '' }}
              className={cn(
                'block rounded-lg px-2 py-1.5 text-sm hover:bg-mist',
                !query.category && 'bg-brand-50 font-semibold text-brand-700',
              )}
            >
              {t('common.allCategories')}
            </Link>
          </li>
          {categories?.map((c) => (
            <li key={c.id}>
              <Link
                to={{
                  pathname: `/category/${c.slug}`,
                  search: query.q ? `?q=${encodeURIComponent(query.q)}` : '',
                }}
                aria-current={query.category === c.slug ? 'page' : undefined}
                className={cn(
                  'block rounded-lg px-2 py-1.5 text-sm hover:bg-mist',
                  query.category === c.slug && 'bg-brand-50 font-semibold text-brand-700',
                )}
              >
                {pick(c.name, lang)}
              </Link>
            </li>
          ))}
        </ul>
      </fieldset>

      <form className={group} onSubmit={applyPrice}>
        <fieldset>
          <legend className={heading}>{t('shop.price')}</legend>
          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="f-min">
              {t('shop.min')}
            </label>
            <Input
              id="f-min"
              inputMode="numeric"
              type="number"
              min={0}
              placeholder={priceRange ? String(priceRange[0]) : t('shop.min')}
              value={min}
              onChange={(e) => setMin(e.target.value)}
              className="h-10 px-3 text-sm"
            />
            <span className="text-muted" aria-hidden>
              –
            </span>
            <label className="sr-only" htmlFor="f-max">
              {t('shop.max')}
            </label>
            <Input
              id="f-max"
              inputMode="numeric"
              type="number"
              min={0}
              placeholder={priceRange ? String(priceRange[1]) : t('shop.max')}
              value={max}
              onChange={(e) => setMax(e.target.value)}
              className="h-10 px-3 text-sm"
            />
            <Button
              type="submit"
              size="sm"
              variant="dark"
              className="h-10"
              aria-label={t('shop.filter')}
            >
              OK
            </Button>
          </div>
        </fieldset>
      </form>

      <fieldset className={group}>
        <legend className={heading}>{t('shop.availability')}</legend>
        <Checkbox
          label={t('shop.onSale')}
          checked={!!query.onSale}
          onChange={(e) => update({ sale: e.target.checked ? '1' : undefined })}
        />
        <Checkbox
          label={t('shop.inStock')}
          checked={!!query.inStock}
          onChange={(e) => update({ stock: e.target.checked ? '1' : undefined })}
        />
      </fieldset>

      <fieldset>
        <legend className={heading}>{t('shop.rating')}</legend>
        <div className="flex flex-col gap-1">
          {[4, 3].map((n) => (
            <label
              key={n}
              className="flex cursor-pointer items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-mist"
            >
              <input
                type="radio"
                name="rating"
                className="size-4 accent-brand-600"
                checked={query.minRating === n}
                onChange={() => update({ rating: String(n) })}
              />
              <Stars value={n} />
              <span className="text-sm">{t('shop.ratingUp', { n })}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  )
}

function Pagination({
  page,
  pageCount,
  onPage,
}: {
  page: number
  pageCount: number
  onPage: (p: number) => void
}) {
  const { t } = useTranslation()
  if (pageCount <= 1) return null
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1).filter(
    (p) => p === 1 || p === pageCount || Math.abs(p - page) <= 1,
  )
  const btn = 'grid size-11 place-items-center rounded-full text-sm font-semibold transition-colors'
  return (
    <nav
      aria-label={t('shop.pagination')}
      className="mt-12 flex items-center justify-center gap-1.5"
    >
      <button
        type="button"
        className={cn(btn, 'hover:bg-mist disabled:opacity-35')}
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        aria-label={t('common.previous')}
      >
        <ChevronLeft className="size-5 flip-rtl" aria-hidden />
      </button>
      {pages.map((p, i) => (
        <span key={p} className="flex items-center gap-1.5">
          {i > 0 && p - pages[i - 1]! > 1 && <span className="px-1 text-muted">…</span>}
          <button
            type="button"
            onClick={() => onPage(p)}
            aria-current={p === page ? 'page' : undefined}
            aria-label={t('shop.page', { n: p })}
            className={cn(btn, 'tabular', p === page ? 'bg-ink text-white' : 'hover:bg-mist')}
          >
            {p}
          </button>
        </span>
      ))}
      <button
        type="button"
        className={cn(btn, 'hover:bg-mist disabled:opacity-35')}
        disabled={page >= pageCount}
        onClick={() => onPage(page + 1)}
        aria-label={t('common.next')}
      >
        <ChevronRight className="size-5 flip-rtl" aria-hidden />
      </button>
    </nav>
  )
}

export default function ShopPage() {
  const { t } = useTranslation()
  const lang = useLang()
  const { query, update } = useShopQuery()
  const { data: categories } = useCategories()
  const { data, isLoading, isError, isFetching, isPlaceholderData, refetch, error } =
    useProducts(query)
  const [drawer, setDrawer] = useState(false)

  const category = categories?.find((c) => c.slug === query.category)
  const title = query.q
    ? t('shop.searchTitle', { q: query.q })
    : category
      ? pick(category.name, lang)
      : query.onSale
        ? t('common.deals')
        : t('shop.title')
  useDocumentMeta(title)

  const chips = useMemo(() => {
    const list: { key: string; label: string; clear: Record<string, undefined> }[] = []
    if (query.q) list.push({ key: 'q', label: `“${query.q}”`, clear: { q: undefined } })
    if (query.minPrice != null || query.maxPrice != null)
      list.push({
        key: 'price',
        label: `${query.minPrice != null ? formatPrice(query.minPrice, lang) : '0'} – ${query.maxPrice != null ? formatPrice(query.maxPrice, lang) : '∞'}`,
        clear: { min: undefined, max: undefined },
      })
    if (query.onSale)
      list.push({ key: 'sale', label: t('shop.onSale'), clear: { sale: undefined } })
    if (query.inStock)
      list.push({ key: 'stock', label: t('shop.inStock'), clear: { stock: undefined } })
    if (query.minRating)
      list.push({
        key: 'rating',
        label: t('shop.ratingUp', { n: query.minRating }),
        clear: { rating: undefined },
      })
    return list
  }, [query, lang, t])

  const onPage = (p: number) => {
    update({ page: String(p) }, true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const filters = <Filters query={query} update={update} priceRange={data?.priceRange} />

  return (
    <Container className="pt-4 pb-8 sm:pt-6">
      <Breadcrumbs
        items={[
          { label: t('common.shop'), to: '/shop' },
          ...(category ? [{ label: pick(category.name, lang) }] : []),
        ]}
      />
      <div className="mt-3 mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-h1 font-bold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted" aria-live="polite">
            {data ? (
              t('shop.results', { count: data.total })
            ) : (
              <span className="inline-block">
                <Skeleton className="h-4 w-24" />
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[15.5rem_minmax(0,1fr)]">
        <aside aria-label={t('shop.filters')} className="hidden lg:block">
          <div className="sticky top-40">{filters}</div>
        </aside>

        <div>
          <div className="sticky top-[7.25rem] z-20 -mx-4 mb-4 flex items-center gap-2 border-b border-line bg-surface/95 px-4 py-2.5 backdrop-blur sm:top-[7.5rem] sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
            <Button
              variant="secondary"
              size="sm"
              className="h-10 lg:hidden"
              icon={<SlidersHorizontal className="size-4" aria-hidden />}
              onClick={() => setDrawer(true)}
            >
              {t('shop.filters')}
              {chips.length > 0 && (
                <span className="tabular grid size-5 place-items-center rounded-full bg-brand-600 text-[0.7rem] text-white">
                  {chips.length}
                </span>
              )}
            </Button>
            <div className="ms-auto flex items-center gap-2">
              <label
                htmlFor="sort"
                className="hidden text-sm whitespace-nowrap text-muted sm:block"
              >
                {t('shop.sort')}
              </label>
              <Select
                id="sort"
                aria-label={t('shop.sort')}
                value={query.sort}
                onChange={(e) => update({ sort: e.target.value })}
                className="h-10 w-auto min-w-44 rounded-full py-0 text-sm"
              >
                {SORTS.map((s) => (
                  <option key={s} value={s}>
                    {t(`shop.sortOptions.${s}`)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {chips.length > 0 && (
            <ul className="mb-5 flex flex-wrap items-center gap-2">
              {chips.map((c) => (
                <li key={c.key}>
                  <button
                    type="button"
                    onClick={() => update(c.clear)}
                    aria-label={t('shop.removeFilter', { label: c.label })}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-50 ps-3.5 pe-2 text-sm font-medium text-brand-800 hover:bg-brand-100"
                  >
                    {c.label}
                    <X className="size-4" aria-hidden />
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() =>
                    update({
                      q: undefined,
                      min: undefined,
                      max: undefined,
                      sale: undefined,
                      stock: undefined,
                      rating: undefined,
                    })
                  }
                  className="h-9 px-2 text-sm font-semibold text-muted underline underline-offset-4 hover:text-ink"
                >
                  {t('shop.clearAll')}
                </button>
              </li>
            </ul>
          )}

          {isError ? (
            <ErrorState error={error} onRetry={() => void refetch()} />
          ) : isLoading ? (
            <ProductGrid className="xl:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </ProductGrid>
          ) : data && data.items.length === 0 ? (
            <EmptyState
              icon={<SearchX aria-hidden />}
              title={t('shop.emptyTitle')}
              text={t('shop.emptyText')}
              action={
                <Button
                  variant="secondary"
                  onClick={() =>
                    update({
                      q: undefined,
                      min: undefined,
                      max: undefined,
                      sale: undefined,
                      stock: undefined,
                      rating: undefined,
                    })
                  }
                >
                  {t('shop.clearAll')}
                </Button>
              }
            />
          ) : (
            <>
              <h2 className="sr-only">{t('shop.results', { count: data?.total ?? 0 })}</h2>
              <ProductGrid
                className={cn(
                  'xl:grid-cols-4 transition-opacity',
                  isFetching && isPlaceholderData && 'opacity-60',
                )}
              >
                {data?.items.map((p, i) => (
                  <ProductCard key={p.id} product={p} priority={i < 2} />
                ))}
              </ProductGrid>
              {data && <Pagination page={data.page} pageCount={data.pageCount} onPage={onPage} />}
            </>
          )}
        </div>
      </div>

      <Sheet
        open={drawer}
        onClose={() => setDrawer(false)}
        side="bottom"
        title={t('shop.filters')}
        footer={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={() =>
                update({
                  min: undefined,
                  max: undefined,
                  sale: undefined,
                  stock: undefined,
                  rating: undefined,
                })
              }
            >
              {t('shop.clearAll')}
            </Button>
            <Button block onClick={() => setDrawer(false)} data-autofocus>
              {t('shop.showResults', { count: data?.total ?? 0 })}
            </Button>
          </div>
        }
      >
        <div className="p-5">{filters}</div>
      </Sheet>
    </Container>
  )
}
