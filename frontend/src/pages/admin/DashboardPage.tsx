import { useQuery } from '@tanstack/react-query'
import { Banknote, Clock, ShoppingBasket, ShoppingCart } from 'lucide-react'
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
import { Img } from '@/components/ui/Img'
import { Skeleton } from '@/components/ui/Skeleton'
import { ErrorState } from '@/components/ui/States'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { api } from '@/lib/api'
import { ORDER_STATUSES } from '@/lib/orderStatus'
import { formatDate, formatNumber, formatPrice, pick } from '@/lib/formatters'

export default function DashboardPage() {
  const { t } = useTranslation()
  const lang = useLang()
  useDocumentMeta(t('admin.nav.dashboard'))
  const stats = useQuery({ queryKey: ['admin', 'stats'], queryFn: () => api.admin.stats() })
  const recent = useQuery({
    queryKey: ['admin', 'orders', 'all', ''],
    queryFn: () => api.admin.orders({}),
  })

  if (stats.isError) return <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
  const s = stats.data

  const cards = [
    {
      label: t('admin.dashboard.revenue'),
      value: s && formatPrice(s.revenue, lang),
      icon: Banknote,
      tone: 'bg-mint-50 text-mint-600',
    },
    {
      label: t('admin.dashboard.orders'),
      value: s && formatNumber(s.orders, lang),
      icon: ShoppingCart,
      tone: 'bg-brand-50 text-brand-600',
    },
    {
      label: t('admin.dashboard.newOrders'),
      value: s && formatNumber(s.newOrders, lang),
      icon: Clock,
      tone: 'bg-saffron-100 text-saffron-700',
    },
    {
      label: t('admin.dashboard.avgBasket'),
      value: s && formatPrice(s.avgBasket, lang),
      icon: ShoppingBasket,
      tone: 'bg-sale-50 text-sale-600',
    },
  ]

  return (
    <div className="flex flex-col gap-5">
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, tone }) => (
          <li
            key={label}
            className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 sm:gap-4 sm:p-5"
          >
            <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tone}`}>
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-caption text-muted sm:text-sm">{label}</span>
              {value ? (
                <span className="tabular block truncate text-lg font-bold sm:text-xl">{value}</span>
              ) : (
                <Skeleton className="mt-1 h-6 w-20" />
              )}
            </span>
          </li>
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
                      <stop offset="0" stopColor="#2a3bc4" stopOpacity={0.28} />
                      <stop offset="1" stopColor="#2a3bc4" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#e3e6ef" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(d: string) => d.slice(8)}
                    tick={{ fontSize: 12, fill: '#545b78' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 12, fill: '#545b78' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    labelFormatter={(d) => formatDate(String(d), lang)}
                    formatter={(v) => [formatNumber(Number(v), lang), t('admin.dashboard.orders')]}
                    contentStyle={{ borderRadius: 12, border: '1px solid #e3e6ef' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="orders"
                    stroke="#2a3bc4"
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
          <ul className="flex flex-col gap-3">
            {ORDER_STATUSES.map((st) => {
              const n = s?.byStatus[st] ?? 0
              const pct = s ? (n / Math.max(1, s.orders)) * 100 : 0
              return (
                <li key={st} className="flex items-center gap-3">
                  <StatusBadge status={st} className="w-36 shrink-0 justify-start" />
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-mist" aria-hidden>
                    <span
                      className="block h-full rounded-full bg-brand-600"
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

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel
          title={t('admin.dashboard.recent')}
          action={
            <Link
              to="/admin/orders"
              className="text-sm font-semibold text-brand-700 hover:underline"
            >
              {t('common.viewAll')}
            </Link>
          }
        >
          <ul className="divide-y divide-line">
            {recent.isLoading &&
              Array.from({ length: 5 }, (_, i) => (
                <li key={i} className="py-3">
                  <Skeleton className="h-10" />
                </li>
              ))}
            {recent.data?.slice(0, 6).map((o) => (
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
            {s?.topProducts.map(({ product, sold }, i) => (
              <li key={product.id} className="flex items-center gap-3">
                <span className="tabular w-4 text-sm font-bold text-muted">{i + 1}</span>
                <Img
                  src={product.images[0]!}
                  alt=""
                  sizes="40px"
                  wrapperClassName="size-10 shrink-0 rounded-lg"
                />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {pick(product.title, lang)}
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
