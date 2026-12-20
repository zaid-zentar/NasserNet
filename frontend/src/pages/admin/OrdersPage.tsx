import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MapPin, Phone, Search, ShoppingCart } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { FilterTabs, Panel } from '@/components/admin/Panel'
import { StatusBadge } from '@/components/admin/StatusBadge'
import { Button } from '@/components/ui/Button'
import { Input, Select, Textarea } from '@/components/ui/Field'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { api } from '@/lib/api'
import { ORDER_STATUSES } from '@/lib/orderStatus'
import { formatDate, formatPrice, pick } from '@/lib/formatters'
import type { Order, OrderStatus } from '@/lib/types'

function OrderDrawer({ order, onClose }: { order: Order | null; onClose: () => void }) {
  const { t } = useTranslation()
  const lang = useLang()
  const qc = useQueryClient()
  const [status, setStatus] = useState<OrderStatus>(order?.status ?? 'new')
  const [notes, setNotes] = useState(order?.adminNotes ?? '')
  const [shown, setShown] = useState(order)
  if (order !== shown) {
    setShown(order)
    if (order) {
      setStatus(order.status)
      setNotes(order.adminNotes)
    }
  }
  const save = useMutation({
    mutationFn: () => api.admin.updateOrder(order!.id, { status, adminNotes: notes }),
    onSuccess: () => {
      toast.success(t('admin.orders.updated'))
      void qc.invalidateQueries({ queryKey: ['admin'] })
      onClose()
    },
  })
  return (
    <Sheet
      open={!!order}
      onClose={onClose}
      title={order ? t('admin.orders.detail', { code: order.publicCode }) : ''}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button block loading={save.isPending} onClick={() => save.mutate()}>
            {t('common.save')}
          </Button>
        </div>
      }
    >
      {order && (
        <div className="flex flex-col gap-5 p-5">
          <div className="flex items-center justify-between">
            <StatusBadge status={order.status} />
            <span className="text-sm text-muted">{formatDate(order.createdAt, lang, true)}</span>
          </div>
          <div className="rounded-2xl bg-mist p-4">
            <p className="font-bold">{order.customer.fullName}</p>
            <p className="mt-2 flex items-center gap-2 text-sm">
              <Phone className="size-4 text-muted" aria-hidden />
              <span dir="ltr">{order.customer.phone}</span>
            </p>
            <p className="mt-1 flex items-start gap-2 text-sm">
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
              {order.customer.address}, {order.customer.city}
            </p>
            <a
              href={`tel:${order.customer.phone}`}
              className="mt-3 inline-flex h-9 items-center gap-2 rounded-full bg-mint-600 px-4 text-sm font-semibold text-white hover:bg-mint-700"
            >
              <Phone className="size-4" aria-hidden />
              {t('admin.orders.call')}
            </a>
          </div>
          {order.customer.notes && (
            <div>
              <p className="text-sm font-bold">{t('admin.orders.notes')}</p>
              <p className="mt-1 text-sm text-ink-2">{order.customer.notes}</p>
            </div>
          )}
          <div>
            <p className="mb-2 text-sm font-bold">{t('admin.orders.items')}</p>
            <ul className="flex flex-col gap-2 text-sm">
              {order.items.map((it) => (
                <li key={it.productId} className="flex justify-between gap-3">
                  <span>
                    {it.qty} × {pick(it.title, lang)}
                    {it.variant?.size ? ` (${it.variant.size})` : ''}
                  </span>
                  <span className="tabular">{formatPrice(it.price * it.qty, lang)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 flex flex-col gap-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">{t('cart.delivery')}</dt>
                <dd className="tabular">
                  {order.deliveryFee ? formatPrice(order.deliveryFee, lang) : t('common.free')}
                </dd>
              </div>
              <div className="flex justify-between font-bold">
                <dt>{t('cart.total')}</dt>
                <dd className="tabular">{formatPrice(order.total, lang)}</dd>
              </div>
            </dl>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-bold">{t('admin.orders.changeStatus')}</span>
            <Select value={status} onChange={(e) => setStatus(e.target.value as OrderStatus)}>
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`track.status.${s}`)}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-bold">{t('admin.orders.adminNotes')}</span>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          </label>
        </div>
      )}
    </Sheet>
  )
}

export default function OrdersPage() {
  const { t } = useTranslation()
  const lang = useLang()
  useDocumentMeta(t('admin.nav.orders'))
  const [status, setStatus] = useState<OrderStatus | 'all'>('all')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Order | null>(null)
  const all = useQuery({
    queryKey: ['admin', 'orders', 'all', ''],
    queryFn: () => api.admin.orders({}),
  })
  const list = useQuery({
    queryKey: ['admin', 'orders', status, search],
    queryFn: () => api.admin.orders({ status, search }),
  })

  const count = (s: OrderStatus) => all.data?.filter((o) => o.status === s).length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <FilterTabs
          label={t('admin.orders.status')}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: t('admin.orders.all'), count: all.data?.length },
            ...ORDER_STATUSES.map((s) => ({
              value: s,
              label: t(`track.status.${s}`),
              count: count(s),
            })),
          ]}
        />
        <label className="relative lg:w-80">
          <span className="sr-only">{t('admin.orders.search')}</span>
          <Search
            className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.orders.search')}
            className="h-10 rounded-full ps-10 text-sm"
          />
        </label>
      </div>

      <Panel className="p-0 sm:p-0">
        {list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : list.data?.length === 0 ? (
          <EmptyState icon={<ShoppingCart aria-hidden />} title={t('admin.orders.empty')} />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="border-b border-line text-start text-caption text-muted">
                  <tr>
                    {['code', 'customer', 'city', 'date', 'total', 'status'].map((h) => (
                      <th key={h} scope="col" className="px-5 py-3 text-start font-semibold">
                        {t(`admin.orders.${h}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {list.isLoading &&
                    Array.from({ length: 8 }, (_, i) => (
                      <tr key={i}>
                        <td colSpan={6} className="px-5 py-3">
                          <Skeleton className="h-6" />
                        </td>
                      </tr>
                    ))}
                  {list.data?.map((o) => (
                    <tr
                      key={o.id}
                      className="cursor-pointer hover:bg-mist"
                      onClick={() => setSelected(o)}
                    >
                      <td className="px-5 py-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelected(o)
                          }}
                          aria-label={t('admin.orders.open', { code: o.publicCode })}
                          className="tabular font-semibold text-brand-700 hover:underline"
                          dir="ltr"
                        >
                          {o.publicCode}
                        </button>
                      </td>
                      <td className="px-5 py-3">
                        <span className="block font-medium">{o.customer.fullName}</span>
                        <span className="tabular block text-caption text-muted" dir="ltr">
                          {o.customer.phone}
                        </span>
                      </td>
                      <td className="px-5 py-3">{o.customer.city}</td>
                      <td className="px-5 py-3 whitespace-nowrap text-muted">
                        {formatDate(o.createdAt, lang, true)}
                      </td>
                      <td className="tabular px-5 py-3 font-semibold whitespace-nowrap">
                        {formatPrice(o.total, lang)}
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge status={o.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mobile cards */}
            <ul className="divide-y divide-line md:hidden">
              {list.isLoading &&
                Array.from({ length: 6 }, (_, i) => (
                  <li key={i} className="p-4">
                    <Skeleton className="h-12" />
                  </li>
                ))}
              {list.data?.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(o)}
                    className="flex w-full items-start justify-between gap-3 p-4 text-start hover:bg-mist"
                  >
                    <span className="min-w-0">
                      <span className="tabular block font-semibold" dir="ltr">
                        {o.publicCode}
                      </span>
                      <span className="block truncate text-sm text-muted">
                        {o.customer.fullName}, {o.customer.city}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="tabular text-sm font-semibold">
                        {formatPrice(o.total, lang)}
                      </span>
                      <StatusBadge status={o.status} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
      <OrderDrawer order={selected} onClose={() => setSelected(null)} />
    </div>
  )
}
