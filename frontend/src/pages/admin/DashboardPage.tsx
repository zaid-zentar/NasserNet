import {
  Banknote,
  CircleCheck,
  PackageX,
  PhoneCall,
  ReceiptText,
  ShoppingBasket,
  ShoppingCart,
  Truck,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { Panel } from '@/components/admin/Panel'
import { StatusBadge } from '@/components/admin/StatusBadge'
import { Skeleton } from '@/components/ui/Skeleton'
import { ErrorState } from '@/components/ui/States'
import { useAdminOrders, useDashboardInsights } from '@/hooks/adminQueries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { api } from '@/lib/api'
import { computeCodStats, computeDashboard, type Outcome } from '@/lib/codStats'
import { formatDate, formatNumber, formatPrice, pick } from '@/lib/formatters'
import { ORDER_STATUSES } from '@/lib/orderStatus'
import type { Language, Recommendation } from '@/lib/types'
import { cn } from '@/lib/utils'

/** Recharts writes colours as SVG attributes, which do not resolve var(); read the token instead. */
const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim()

const percent = (v: number | null, lang: Language) =>
  v == null
    ? '—'
    : new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : lang, {
        style: 'percent',
        maximumFractionDigits: 0,
      }).format(v)

function Kpi({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  to,
}: {
  label: string
  value?: string
  hint?: string
  icon: typeof Banknote
  tone: string
  to?: string
}) {
  const body = (
    <>
      <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', tone)}>
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-caption text-muted sm:text-sm">{label}</span>
        {value != null ? (
          <span className="tabular block truncate text-lg font-semibold sm:text-xl">{value}</span>
        ) : (
          <Skeleton className="mt-1 h-6 w-20" />
        )}
        {hint && <span className="block truncate text-caption text-muted">{hint}</span>}
      </span>
    </>
  )
  const cls =
    'flex h-full items-center gap-3 rounded-2xl border border-line bg-surface p-4 sm:gap-4 sm:p-5'
  return (
    <li>
      {to ? (
        <Link to={to} className={cn(cls, 'hover:border-ink')}>
          {body}
        </Link>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
  )
}

/** Orders, delivered, refused, refusal rate and cash collected per row. */
function OutcomeTable({
  title,
  head,
  rows,
  empty,
}: {
  title: string
  head: string
  rows: (Outcome & { key: string; label: ReactNode })[] | undefined
  empty: string
}) {
  const { t } = useTranslation()
  const lang = useLang()
  return (
    <Panel title={title} className="p-0 sm:p-0">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-y border-line text-caption text-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5 text-start font-semibold sm:px-5">
                {head}
              </th>
              <th scope="col" className="px-3 py-2.5 text-end font-semibold">
                {t('admin.cod.orders')}
              </th>
              <th scope="col" className="px-3 py-2.5 text-end font-semibold">
                {t('track.status.delivered')}
              </th>
              <th scope="col" className="px-3 py-2.5 text-end font-semibold">
                {t('track.status.returned')}
              </th>
              <th scope="col" className="px-3 py-2.5 text-end font-semibold">
                {t('admin.cod.refusalRate')}
              </th>
              <th scope="col" className="px-4 py-2.5 text-end font-semibold sm:px-5">
                {t('admin.cod.collected')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {!rows &&
              Array.from({ length: 4 }, (_, i) => (
                <tr key={i}>
                  <td colSpan={6} className="px-5 py-2.5">
                    <Skeleton className="h-5" />
                  </td>
                </tr>
              ))}
            {rows?.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-6 text-center text-muted">
                  {empty}
                </td>
              </tr>
            )}
            {rows?.slice(0, 10).map((r) => (
              <tr key={r.key}>
                <td className="max-w-56 truncate px-4 py-2.5 font-medium sm:px-5">{r.label}</td>
                <td className="tabular px-3 py-2.5 text-end">{formatNumber(r.orders, lang)}</td>
                <td className="tabular px-3 py-2.5 text-end">{formatNumber(r.delivered, lang)}</td>
                <td className="tabular px-3 py-2.5 text-end">{formatNumber(r.returned, lang)}</td>
                <td
                  className={cn(
                    'tabular px-3 py-2.5 text-end font-semibold',
                    (r.refusalRate ?? 0) >= 0.3 && 'text-sale-700',
                  )}
                >
                  {percent(r.refusalRate, lang)}
                </td>
                <td className="tabular px-4 py-2.5 text-end whitespace-nowrap sm:px-5">
                  {formatPrice(r.collected, lang)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

/** Rates in recommendation texts are shown as percentages. */
function recommendationParams(r: Recommendation, lang: Language) {
  return Object.fromEntries(
    Object.entries(r.params).map(([k, v]) => [
      k,
      typeof v === 'number' ? (/Rate$/.test(k) ? percent(v, lang) : formatNumber(v, lang)) : v,
    ]),
  )
}

const SEVERITY_DOT = { high: 'bg-sale-600', medium: 'bg-saffron-500', low: 'bg-muted' }

/** What the backend's rules found, low stock and store traffic, last 30 days. */
function Insights() {
  const { t } = useTranslation()
  const lang = useLang()
  const { data, isError, error, refetch } = useDashboardInsights()
  const named = !!data?.recommendations.some((r) => r.productId)
  const products = useQuery({
    queryKey: ['admin', 'products', '', ''],
    queryFn: () => api.admin.products({}),
    enabled: named,
  })
  if (isError)
    return (
      <Panel title={t('admin.dashboard.toReview')}>
        <ErrorState error={error} onRetry={() => void refetch()} />
      </Panel>
    )
  const nameOf = (id: string) => {
    const p = products.data?.find((x) => x.id === id)
    return p ? pick(p.title, lang) : undefined
  }
  const loading = Array.from({ length: 3 }, (_, i) => (
    <li key={i}>
      <Skeleton className="h-6" />
    </li>
  ))
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Panel title={t('admin.dashboard.toReview')}>
        <ul className="flex flex-col gap-3" data-testid="recommendations">
          {!data && loading}
          {data?.recommendations.length === 0 && (
            <li className="text-sm text-muted">{t('admin.dashboard.nothingToReview')}</li>
          )}
          {data?.recommendations.slice(0, 8).map((r, i) => (
            <li key={i} className="flex items-start gap-3 text-sm">
              <span
                className={cn('mt-1.5 size-2 shrink-0 rounded-full', SEVERITY_DOT[r.severity])}
                aria-hidden
              />
              <span className="min-w-0">
                {r.productId && (
                  <Link
                    to={`/admin/products/${r.productId}`}
                    className="block truncate font-medium hover:underline"
                  >
                    {nameOf(r.productId) ?? '…'}
                  </Link>
                )}
                <span className="text-ink-2">
                  {t(`admin.${r.messageKey}`, recommendationParams(r, lang))}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Panel>
      <div className="flex flex-col gap-5">
        <Panel title={t('admin.dashboard.lowStock')}>
          <ul className="flex flex-col gap-3" data-testid="low-stock">
            {!data && loading}
            {data?.lowStock.length === 0 && (
              <li className="text-sm text-muted">{t('admin.dashboard.stockOk')}</li>
            )}
            {data?.lowStock.slice(0, 6).map((p) => (
              <li key={p.productId} className="flex items-center gap-3 text-sm">
                <Link
                  to={`/admin/products/${p.productId}`}
                  className="min-w-0 flex-1 truncate font-medium hover:underline"
                >
                  {pick(p.title, lang)}
                </Link>
                <span className={cn('tabular font-semibold', p.stock === 0 && 'text-sale-700')}>
                  {formatNumber(p.stock, lang)}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={t('admin.dashboard.mostViewed')}>
          <p className="mb-3 text-caption text-muted">
            {data
              ? t('admin.dashboard.conversion', {
                  rate: percent(data.kpis.conversionRate, lang),
                  sessions: formatNumber(data.kpis.sessionsWithViews, lang),
                })
              : ' '}
          </p>
          <ol className="flex flex-col gap-3">
            {!data && loading}
            {data?.mostViewed.length === 0 && (
              <li className="text-sm text-muted">{t('admin.dashboard.noViews')}</li>
            )}
            {data?.mostViewed.slice(0, 5).map((p, i) => (
              <li key={p.productId} className="flex items-center gap-3 text-sm">
                <span className="tabular w-4 font-semibold text-muted">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  {p.title ? pick(p.title, lang) : '—'}
                </span>
                <span className="tabular text-muted">{formatNumber(p.value, lang)}</span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </div>
  )
}

/**
 * COD dashboard. Order figures are computed from the real orders list
 * (src/lib/codStats.ts); views, low stock and recommendations come from
 * `GET /admin/dashboard`. Nothing is estimated or padded.
 */
export default function DashboardPage() {
  const { t } = useTranslation()
  const lang = useLang()
  useDocumentMeta(t('admin.nav.dashboard'))
  const orders = useAdminOrders()
  const data = orders.data
  const cod = useMemo(() => (data ? computeCodStats(data) : undefined), [data])
  const s = useMemo(() => (data ? computeDashboard(data, ORDER_STATUSES) : undefined), [data])

  const colors = useMemo(
    () => ({ line: token('line'), muted: token('muted'), accent: token('brand-600') }),
    [],
  )

  if (orders.isError)
    return <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />

  const kpis = [
    {
      label: t('admin.cod.collected'),
      value: cod && formatPrice(cod.collected, lang),
      hint: cod && t('admin.cod.orderedValue', { value: formatPrice(cod.orderedValue, lang) }),
      icon: Banknote,
      tone: 'bg-mint-50 text-mint-700',
    },
    {
      label: t('admin.cod.confirmationRate'),
      value: cod && percent(cod.confirmationRate, lang),
      hint: t('admin.cod.confirmationHint'),
      icon: CircleCheck,
      tone: 'bg-brand-100 text-brand-700',
    },
    {
      label: t('admin.cod.deliveryRate'),
      value: cod && percent(cod.deliveryRate, lang),
      hint: cod && t('admin.cod.inTransit', { count: cod.inTransit }),
      icon: Truck,
      tone: 'bg-paper-3 text-ink',
    },
    {
      label: t('admin.cod.refusalRate'),
      value: cod && percent(cod.refusalRate, lang),
      hint: t('admin.cod.refusalHint'),
      icon: PackageX,
      tone: 'bg-sale-50 text-sale-700',
    },
    {
      label: t('admin.dashboard.orders'),
      value: s && formatNumber(s.orders, lang),
      icon: ShoppingCart,
      tone: 'bg-paper-3 text-ink',
    },
    {
      label: t('admin.dashboard.newOrders'),
      value: s && formatNumber(s.newOrders, lang),
      hint: t('admin.cod.openQueue'),
      icon: PhoneCall,
      tone: 'bg-saffron-100 text-saffron-700',
      to: '/admin/calls',
    },
    {
      label: t('admin.dashboard.avgBasket'),
      value: s && formatPrice(s.avgBasket, lang),
      icon: ShoppingBasket,
      tone: 'bg-paper-3 text-ink',
    },
    {
      label: t('admin.cod.sources'),
      value: cod && formatNumber(cod.bySource.filter((r) => r.source).length, lang),
      hint: t('admin.cod.sourcesHint'),
      icon: ReceiptText,
      tone: 'bg-paper-3 text-ink',
    },
  ]

  return (
    <div className="flex flex-col gap-5">
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kpis.map((k) => (
          <Kpi key={k.label} {...k} />
        ))}
      </ul>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title={t('admin.dashboard.chart')}>
          <div className="h-64" dir="ltr">
            {s ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={s.daily} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                  <defs>
                    <linearGradient id="fillOrders" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0" stopColor={colors.accent} stopOpacity={0.25} />
                      <stop offset="1" stopColor={colors.accent} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={colors.line} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(d: string) => d.slice(8)}
                    tick={{ fontSize: 12, fill: colors.muted }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: colors.muted }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    labelFormatter={(d) => formatDate(String(d), lang)}
                    formatter={(v) => [formatNumber(Number(v), lang), t('admin.dashboard.orders')]}
                    contentStyle={{ borderRadius: 12, border: `1px solid ${colors.line}` }}
                  />
                  <Area
                    type="monotone"
                    dataKey="orders"
                    stroke={colors.accent}
                    strokeWidth={2.5}
                    fill="url(#fillOrders)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <Skeleton className="h-full w-full" />
            )}
          </div>
        </Panel>

        <Panel title={t('admin.dashboard.byStatus')}>
          <ul className="flex flex-col gap-2.5">
            {ORDER_STATUSES.map((st) => {
              const n = s?.byStatus[st] ?? 0
              const pct = s ? (n / Math.max(1, s.orders)) * 100 : 0
              return (
                <li key={st} className="flex items-center gap-3">
                  <StatusBadge status={st} className="w-36 shrink-0 justify-start" />
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-mist" aria-hidden>
                    <span
                      className="block h-full rounded-full bg-ink"
                      style={{ width: `${pct}%` }}
                    />
                  </span>
                  <span className="tabular w-8 text-end text-sm font-semibold">{n}</span>
                </li>
              )
            })}
          </ul>
        </Panel>
      </div>

      <Insights />

      <OutcomeTable
        title={t('admin.cod.bySource')}
        head={t('admin.cod.source')}
        empty={t('admin.cod.noSources')}
        rows={cod?.bySource.map((r) => ({
          ...r,
          key: `${r.source}-${r.campaign ?? ''}`,
          label: r.source ? (
            <>
              {r.source}
              {r.campaign && <span className="text-muted"> / {r.campaign}</span>}
            </>
          ) : (
            <span className="text-muted">{t('admin.cod.direct')}</span>
          ),
        }))}
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <OutcomeTable
          title={t('admin.cod.byCity')}
          head={t('admin.orders.city')}
          empty={t('admin.orders.empty')}
          rows={cod?.byCity.map((r) => ({ ...r, key: r.city, label: r.city }))}
        />
        <OutcomeTable
          title={t('admin.cod.byProduct')}
          head={t('admin.products.product')}
          empty={t('admin.orders.empty')}
          rows={cod?.byProduct.map((r) => ({
            ...r,
            key: r.productId,
            label: pick(r.title, lang),
          }))}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel
          title={t('admin.dashboard.recent')}
          action={
            <Link to="/admin/orders" className="text-sm font-semibold text-ink hover:underline">
              {t('common.viewAll')}
            </Link>
          }
        >
          <ul className="divide-y divide-line">
            {orders.isLoading &&
              Array.from({ length: 5 }, (_, i) => (
                <li key={i} className="py-3">
                  <Skeleton className="h-10" />
                </li>
              ))}
            {data?.slice(0, 6).map((o) => (
              <li
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"
              >
                <span className="min-w-0">
                  <span className="tabular block text-sm font-semibold" dir="ltr">
                    {o.publicCode}
                  </span>
                  <span className="block text-caption text-muted">
                    {o.customer.fullName}, {o.customer.city}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="tabular text-sm font-semibold">
                    {formatPrice(o.total, lang)}
                  </span>
                  <StatusBadge status={o.status} />
                </span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={t('admin.dashboard.top')}>
          <ol className="flex flex-col gap-3">
            {s?.topProducts.length === 0 && (
              <li className="text-sm text-muted">{t('admin.orders.empty')}</li>
            )}
            {s?.topProducts.map(({ productId, title, sold }, i) => (
              <li key={productId} className="flex items-center gap-3">
                <span className="tabular w-4 text-sm font-semibold text-muted">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {pick(title, lang)}
                </span>
                <span className="tabular text-sm text-muted">{formatNumber(sold, lang)}</span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </div>
  )
}
