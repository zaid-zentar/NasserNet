import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Download,
  Megaphone,
  MapPin,
  MessageCircle,
  Phone,
  PhoneCall,
  Search,
  ShoppingCart,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { FilterTabs, Panel } from '@/components/admin/Panel'
import { PhoneHistory, RiskBadges } from '@/components/admin/Risk'
import { StatusBadge } from '@/components/admin/StatusBadge'
import { Button } from '@/components/ui/Button'
import { Input, Select, Textarea } from '@/components/ui/Field'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useAdminOrders, useRisk } from '@/hooks/adminQueries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { api, errorMessage } from '@/lib/api'
import { ORDER_STATUSES } from '@/lib/orderStatus'
import { cn } from '@/lib/utils'
import { newOrders, useNewOrders } from '@/store/newOrdersStore'
import { changedFields } from '@/lib/changes'
import { formatDate, formatPrice, pick } from '@/lib/formatters'
import type { Order, OrderStatus } from '@/lib/types'
import { confirmMessage, customerWhatsapp } from '@/lib/whatsapp'

function OrderDrawer({
  order,
  onClose,
  onOpen,
}: {
  order: Order | null
  onClose: () => void
  onOpen: (o: Order) => void
}) {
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
    mutationFn: async () => {
      // Only what was edited: another admin may have moved the order since.
      const changes = changedFields(order!, { status, adminNotes: notes })
      return Object.keys(changes).length ? api.admin.updateOrder(order!.id, changes) : order!
    },
    onSuccess: () => {
      toast.success(t('admin.orders.updated'))
      void qc.invalidateQueries({ queryKey: ['admin'] })
      onClose()
    },
    onError: (e) => toast.error(errorMessage(t, e)),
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
            <p className="font-semibold">{order.customer.fullName}</p>
            <p className="mt-2 flex items-center gap-2 text-sm">
              <Phone className="size-4 text-muted" aria-hidden />
              <span dir="ltr">{order.customer.phone}</span>
            </p>
            <p className="mt-1 flex items-start gap-2 text-sm">
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
              {order.customer.address}, {order.customer.city}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a
                data-testid="order-call"
                href={`tel:${order.customer.phone}`}
                className="inline-flex h-9 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-paper hover:bg-ink-2"
              >
                <Phone className="size-4" aria-hidden />
                {t('admin.orders.call')}
              </a>
              <a
                data-testid="order-whatsapp"
                href={customerWhatsapp(order.customer.phone, confirmMessage(order))}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-2 rounded-full bg-mint-600 px-4 text-sm font-semibold text-paper hover:bg-mint-700"
              >
                <MessageCircle className="size-4" aria-hidden />
                WhatsApp
              </a>
            </div>
            {(order.callAttempts ?? 0) > 0 && (
              <p className="mt-3 flex items-center gap-2 text-caption text-muted">
                <PhoneCall className="size-3.5" aria-hidden />
                {t('admin.calls.attempts', { count: order.callAttempts })}
                {order.nextCallAt &&
                  `, ${t('admin.calls.nextCall', { date: formatDate(order.nextCallAt, lang, true) })}`}
              </p>
            )}
          </div>
          <PhoneHistory order={order} onOpen={onOpen} />
          {order.attribution?.source && (
            <p className="flex items-start gap-2 text-sm">
              <Megaphone className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
              <span>
                <span className="font-semibold">{t('admin.orders.source')}: </span>
                {[order.attribution.source, order.attribution.medium, order.attribution.campaign]
                  .filter(Boolean)
                  .join(' / ')}
                {order.attribution.landingPath && (
                  <span className="block text-caption text-muted" dir="ltr">
                    {order.attribution.landingPath}
                  </span>
                )}
              </span>
            </p>
          )}
          {order.customer.notes && (
            <div>
              <p className="text-sm font-semibold">{t('admin.orders.notes')}</p>
              <p className="mt-1 text-sm text-ink-2">{order.customer.notes}</p>
            </div>
          )}
          <div>
            <p className="mb-2 text-sm font-semibold">{t('admin.orders.items')}</p>
            <ul className="flex flex-col gap-2 text-sm">
              {order.items.map((it) => (
                <li key={it.productId} className="flex justify-between gap-3">
                  <span>
                    {it.qty} × {pick(it.title, lang)}
                    {it.variant?.size ? ` (${it.variant.size})` : ''}
                  </span>
                  <span className="tabular">
                    {formatPrice(it.lineTotal ?? it.price * it.qty, lang)}
                  </span>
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
              <div className="flex justify-between font-semibold">
                <dt>{t('cart.total')}</dt>
                <dd className="tabular">{formatPrice(order.total, lang)}</dd>
              </div>
            </dl>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">{t('admin.orders.changeStatus')}</span>
            <Select
              name="status"
              value={status}
              onChange={(e) => setStatus(e.target.value as OrderStatus)}
            >
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`track.status.${s}`)}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">{t('admin.orders.adminNotes')}</span>
            <Textarea
              name="adminNotes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              maxLength={5000}
            />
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
  const [flaggedOnly, setFlaggedOnly] = useState(false)
  const [exporting, setExporting] = useState(false)
  const { highlighted } = useNewOrders()
  const all = useAdminOrders()
  const risk = useRisk()
  const query = useQuery({
    queryKey: ['admin', 'orders', status, search],
    queryFn: () => api.admin.orders({ status, search }),
  })
  const list = {
    ...query,
    data: flaggedOnly ? query.data?.filter((o) => risk.flagsFor(o).length > 0) : query.data,
  }

  const count = (s: OrderStatus) => all.data?.filter((o) => o.status === s).length
  const isNew = (o: Order) => highlighted.includes(o.id)
  const open = (o: Order) => {
    newOrders.unhighlight(o.id)
    setSelected(o)
  }

  // Looking at the list counts as seeing the new orders (the bell resets).
  useEffect(() => newOrders.markSeen(), [])

  const exportCsv = async () => {
    setExporting(true)
    try {
      const blob = await api.admin.exportOrders({ status, search })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      toast.error(errorMessage(t, e))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4 accent-ink"
              checked={flaggedOnly}
              onChange={(e) => setFlaggedOnly(e.target.checked)}
            />
            {t('admin.orders.flaggedOnly')}
          </label>
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              loading={exporting}
              onClick={() => void exportCsv()}
              icon={<Download className="size-4" aria-hidden />}
            >
              {t('admin.orders.export')}
            </Button>
            <label className="relative flex-1 lg:w-80 lg:flex-none">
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
        </div>
      </div>

      <Panel className="p-0 sm:p-0">
        {list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : list.data?.length === 0 ? (
          <EmptyState icon={<ShoppingCart aria-hidden />} title={t('admin.orders.empty')} />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto lg:block">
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
                      data-testid="order-row"
                      data-new={isNew(o) || undefined}
                      className={cn(
                        'cursor-pointer hover:bg-mist',
                        isNew(o) && 'bg-saffron-100/60 hover:bg-saffron-100',
                      )}
                      onClick={() => open(o)}
                    >
                      <td className="px-5 py-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            open(o)
                          }}
                          aria-label={t('admin.orders.open', { code: o.publicCode })}
                          className="tabular font-semibold text-ink hover:underline"
                          dir="ltr"
                        >
                          {o.publicCode}
                        </button>
                        {isNew(o) && (
                          <span className="ms-2 rounded-full bg-saffron-400 px-2 py-0.5 text-[0.65rem] font-semibold text-ink">
                            {t('admin.newOrders.badge')}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <span className="block font-medium">{o.customer.fullName}</span>
                        <span className="tabular block text-caption text-muted" dir="ltr">
                          {o.customer.phone}
                        </span>
                        <RiskBadges flags={risk.flagsFor(o)} className="mt-1" />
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
            <ul className="divide-y divide-line lg:hidden">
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
                    data-testid="order-card"
                    data-new={isNew(o) || undefined}
                    onClick={() => open(o)}
                    className={cn(
                      'flex w-full items-start justify-between gap-3 p-4 text-start hover:bg-mist',
                      isNew(o) && 'bg-saffron-100/60',
                    )}
                  >
                    <span className="min-w-0">
                      <span className="tabular block font-semibold" dir="ltr">
                        {o.publicCode}
                        {isNew(o) && (
                          <span className="ms-2 rounded-full bg-saffron-400 px-2 py-0.5 text-[0.65rem] font-semibold text-ink">
                            {t('admin.newOrders.badge')}
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-sm text-muted">
                        {o.customer.fullName}, {o.customer.city}
                      </span>
                      <RiskBadges flags={risk.flagsFor(o)} className="mt-1" />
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
      <OrderDrawer order={selected} onClose={() => setSelected(null)} onOpen={open} />
    </div>
  )
}
