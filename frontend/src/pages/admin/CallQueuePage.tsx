import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  CalendarClock,
  Check,
  MessageCircle,
  Phone,
  PhoneCall,
  PhoneMissed,
  PhoneOff,
  X,
} from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { FilterTabs, Panel } from '@/components/admin/Panel'
import { PhoneHistory, RiskBadges } from '@/components/admin/Risk'
import { StatusBadge } from '@/components/admin/StatusBadge'
import { Button } from '@/components/ui/Button'
import { Input, Select, Textarea } from '@/components/ui/Field'
import { Skeleton } from '@/components/ui/Skeleton'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useAdminOrders, useRisk } from '@/hooks/adminQueries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { api, errorMessage } from '@/lib/api'
import { AWAITING_CALL } from '@/lib/codStats'
import { formatDate, formatPrice, pick } from '@/lib/formatters'
import type { CallOutcome, Order } from '@/lib/types'
import { cn } from '@/lib/utils'
import { confirmMessage, customerWhatsapp } from '@/lib/whatsapp'

type View = 'due' | 'later' | 'all'

/** Due now: never called, or the callback time has passed. */
const isDue = (o: Order, now: number) => !o.nextCallAt || Date.parse(o.nextCallAt) <= now

/** Oldest waiting orders first; scheduled callbacks by their time. */
function byPriority(a: Order, b: Order) {
  const ka = a.nextCallAt ?? a.createdAt
  const kb = b.nextCallAt ?? b.createdAt
  return ka.localeCompare(kb)
}

/** Value for <input type="datetime-local"> in local time. */
function localInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

const RETRY_HOURS = [1, 3, 24]

function CallCard({ order, onHistory }: { order: Order; onHistory: (o: Order) => void }) {
  const { t } = useTranslation()
  const lang = useLang()
  const qc = useQueryClient()
  const risk = useRisk()
  const flags = risk.flagsFor(order)
  const [mode, setMode] = useState<null | 'no_answer' | 'postponed'>(null)
  const [retry, setRetry] = useState(3)
  const [when, setWhen] = useState(() => localInput(new Date(Date.now() + 86_400_000)))
  const [note, setNote] = useState('')

  const log = useMutation({
    mutationFn: (outcome: CallOutcome) =>
      api.admin.logCall(order.id, {
        outcome,
        nextCallAt:
          outcome === 'no_answer'
            ? new Date(Date.now() + retry * 3_600_000).toISOString()
            : outcome === 'postponed'
              ? new Date(when).toISOString()
              : null,
        note: note.trim() || undefined,
      }),
    onSuccess: (_o, outcome) => {
      toast.success(t(`admin.calls.logged.${outcome}`, { code: order.publicCode }))
      void qc.invalidateQueries({ queryKey: ['admin'] })
    },
    onError: (e) => toast.error(errorMessage(t, e)),
  })

  const phone = order.customer.phone
  return (
    <li
      className={cn(
        'flex flex-col gap-4 rounded-2xl border bg-surface p-4 sm:p-5',
        flags.includes('blacklisted') ? 'border-sale-600' : 'border-line',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className="text-lg font-semibold">{order.customer.fullName}</span>
            <StatusBadge status={order.status} />
          </p>
          <p className="tabular mt-0.5 text-sm text-muted">
            <span dir="ltr">{order.publicCode}</span>, {order.customer.city},{' '}
            {formatDate(order.createdAt, lang, true)}
          </p>
          <RiskBadges flags={flags} className="mt-2" />
        </div>
        <p className="tabular text-end">
          <span className="block text-lg font-semibold">{formatPrice(order.total, lang)}</span>
          <span className="block text-caption text-muted">
            {(order.callAttempts ?? 0) > 0
              ? t('admin.calls.attempts', { count: order.callAttempts })
              : t('admin.calls.notCalled')}
          </span>
        </p>
      </div>

      <ul className="flex flex-col gap-1 text-sm text-ink-2">
        {order.items.map((it) => (
          <li key={`${it.productId}-${it.variant?.size ?? ''}`}>
            {it.qty} × {pick(it.title, lang)}
            {it.variant?.size ? ` (${it.variant.size})` : ''}
          </li>
        ))}
        <li className="text-muted">
          {order.customer.address}
          {order.customer.notes ? `. ${order.customer.notes}` : ''}
        </li>
      </ul>
      {order.nextCallAt && (
        <p className="flex items-center gap-2 text-sm font-medium text-saffron-700">
          <CalendarClock className="size-4" aria-hidden />
          {t('admin.calls.nextCall', { date: formatDate(order.nextCallAt, lang, true) })}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <a
          href={`tel:${phone}`}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper hover:bg-ink-2"
        >
          <Phone className="size-4" aria-hidden />
          <span dir="ltr">{phone}</span>
        </a>
        <a
          href={customerWhatsapp(phone, confirmMessage(order))}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-11 items-center gap-2 rounded-full bg-mint-600 px-5 text-sm font-semibold text-paper hover:bg-mint-700"
        >
          <MessageCircle className="size-4" aria-hidden />
          WhatsApp
        </a>
        <Button variant="ghost" onClick={() => onHistory(order)}>
          {t('admin.history.open')}
        </Button>
      </div>

      <div className="border-t border-line pt-4">
        <p className="mb-2 text-sm font-semibold">{t('admin.calls.outcome')}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            icon={<Check className="size-4" aria-hidden />}
            loading={log.isPending && log.variables === 'confirmed'}
            onClick={() => log.mutate('confirmed')}
          >
            {t('admin.calls.confirm')}
          </Button>
          <Button
            size="sm"
            variant={mode === 'no_answer' ? 'dark' : 'secondary'}
            icon={<PhoneMissed className="size-4" aria-hidden />}
            onClick={() => setMode(mode === 'no_answer' ? null : 'no_answer')}
          >
            {t('admin.calls.noAnswer')}
          </Button>
          <Button
            size="sm"
            variant={mode === 'postponed' ? 'dark' : 'secondary'}
            icon={<CalendarClock className="size-4" aria-hidden />}
            onClick={() => setMode(mode === 'postponed' ? null : 'postponed')}
          >
            {t('admin.calls.postpone')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<PhoneOff className="size-4" aria-hidden />}
            loading={log.isPending && log.variables === 'cancelled'}
            onClick={() => {
              if (window.confirm(t('admin.calls.confirmCancel', { code: order.publicCode })))
                log.mutate('cancelled')
            }}
          >
            {t('admin.calls.cancel')}
          </Button>
        </div>

        {mode && (
          <div className="mt-3 flex flex-col gap-3 rounded-2xl bg-mist p-3 sm:flex-row sm:items-end">
            {mode === 'no_answer' ? (
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                {t('admin.calls.retryIn')}
                <Select
                  value={retry}
                  onChange={(e) => setRetry(Number(e.target.value))}
                  className="h-10 text-sm"
                >
                  {RETRY_HOURS.map((h) => (
                    <option key={h} value={h}>
                      {t('admin.calls.hours', { count: h })}
                    </option>
                  ))}
                </Select>
              </label>
            ) : (
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                {t('admin.calls.callBackOn')}
                <Input
                  type="datetime-local"
                  value={when}
                  min={localInput(new Date())}
                  onChange={(e) => setWhen(e.target.value)}
                  className="h-10 text-sm"
                />
              </label>
            )}
            <label className="flex flex-1 flex-col gap-1.5 text-sm font-semibold">
              {t('admin.calls.note')}
              <Textarea
                rows={1}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="min-h-10 py-2 text-sm"
              />
            </label>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setMode(null)}
                aria-label={t('common.cancel')}
              >
                <X className="size-4" aria-hidden />
              </Button>
              <Button
                size="sm"
                loading={log.isPending}
                disabled={mode === 'postponed' && !when}
                onClick={() => log.mutate(mode)}
              >
                {t('common.save')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </li>
  )
}

/**
 * Confirmation call queue: every order waiting for a call (new, no answer,
 * postponed). Due calls first, oldest first; each call outcome is logged.
 */
export default function CallQueuePage() {
  const { t } = useTranslation()
  useDocumentMeta(t('admin.nav.calls'))
  const orders = useAdminOrders()
  const [view, setView] = useState<View>('due')
  const [history, setHistory] = useState<Order | null>(null)
  // Due-ness is judged at the time the list was fetched (it refreshes every minute).
  const now = orders.dataUpdatedAt
  const waiting = (orders.data ?? [])
    .filter((o) => AWAITING_CALL.includes(o.status))
    .sort(byPriority)
  const due = waiting.filter((o) => isDue(o, now))
  const later = waiting.filter((o) => !isDue(o, now))
  const shown = view === 'due' ? due : view === 'later' ? later : waiting

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            <PhoneCall className="size-5" aria-hidden />
            {t('admin.nav.calls')}
          </h1>
          <FilterTabs
            label={t('admin.nav.calls')}
            value={view}
            onChange={setView}
            options={[
              { value: 'due', label: t('admin.calls.due'), count: orders.data && due.length },
              { value: 'later', label: t('admin.calls.later'), count: orders.data && later.length },
              { value: 'all', label: t('admin.orders.all'), count: orders.data && waiting.length },
            ]}
          />
        </div>
        {orders.isError ? (
          <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
        ) : orders.isLoading ? (
          <ul className="flex flex-col gap-3">
            {Array.from({ length: 3 }, (_, i) => (
              <li key={i}>
                <Skeleton className="h-56 rounded-2xl" />
              </li>
            ))}
          </ul>
        ) : shown.length === 0 ? (
          <Panel>
            <EmptyState icon={<Check aria-hidden />} title={t('admin.calls.empty')} />
          </Panel>
        ) : (
          <ul className="flex flex-col gap-3">
            {shown.map((o) => (
              <CallCard key={o.id} order={o} onHistory={setHistory} />
            ))}
          </ul>
        )}
      </div>
      <aside className="xl:sticky xl:top-20 xl:self-start">
        {history ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <p className="font-semibold">{history.customer.fullName}</p>
              <Button size="sm" variant="ghost" onClick={() => setHistory(null)}>
                {t('common.close')}
              </Button>
            </div>
            <PhoneHistory order={history} onOpen={setHistory} />
          </div>
        ) : (
          <Panel title={t('admin.calls.tipsTitle')}>
            <ul className="flex list-disc flex-col gap-2 ps-5 text-sm text-ink-2">
              {(t('admin.calls.tips', { returnObjects: true }) as unknown as string[]).map(
                (tip) => (
                  <li key={tip}>{tip}</li>
                ),
              )}
            </ul>
          </Panel>
        )}
      </aside>
    </div>
  )
}
