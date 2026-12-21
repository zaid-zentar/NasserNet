import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Ban, Copy, PackageX, ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { useRisk } from '@/hooks/adminQueries'
import { useLang } from '@/hooks/useLang'
import { api } from '@/lib/api'
import type { RiskFlag } from '@/lib/codStats'
import { formatDate, formatPrice } from '@/lib/formatters'
import type { Order } from '@/lib/types'
import { cn } from '@/lib/utils'

import { StatusBadge } from './StatusBadge'

const flagStyle: Record<RiskFlag, { icon: typeof Copy; tone: string }> = {
  duplicate: { icon: Copy, tone: 'bg-saffron-100 text-saffron-700' },
  refuser: { icon: PackageX, tone: 'bg-sale-50 text-sale-700' },
  blacklisted: { icon: Ban, tone: 'bg-ink text-paper' },
}

export function RiskBadges({ flags, className }: { flags: RiskFlag[]; className?: string }) {
  const { t } = useTranslation()
  if (!flags.length) return null
  return (
    <span className={cn('inline-flex flex-wrap gap-1', className)}>
      {flags.map((f) => {
        const { icon: Icon, tone } = flagStyle[f]
        return (
          <span
            key={f}
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-medium whitespace-nowrap',
              tone,
            )}
          >
            <Icon className="size-3" aria-hidden />
            {t(`admin.risk.${f}`)}
          </span>
        )
      })}
    </span>
  )
}

/** Every order from this phone, with delivered / refused counts and the blacklist action. */
export function PhoneHistory({ order, onOpen }: { order: Order; onOpen?: (o: Order) => void }) {
  const { t } = useTranslation()
  const lang = useLang()
  const qc = useQueryClient()
  const risk = useRisk()
  const history = risk.historyFor(order)
  const entry = risk.blacklistEntry(order.customer.phone)
  const [reason, setReason] = useState('')
  const [asking, setAsking] = useState(false)

  const add = useMutation({
    mutationFn: () =>
      api.admin.addToBlacklist({
        phone: order.customer.phone,
        reason:
          reason.trim() || t('admin.blacklist.defaultReason', { count: history?.returned ?? 0 }),
      }),
    onSuccess: () => {
      toast.success(t('admin.blacklist.added'))
      setAsking(false)
      void qc.invalidateQueries({ queryKey: ['admin', 'blacklist'] })
    },
    onError: () => toast.error(t('admin.blacklist.failed')),
  })
  const remove = useMutation({
    mutationFn: () => api.admin.removeFromBlacklist(entry!.id),
    onSuccess: () => {
      toast.success(t('admin.blacklist.removed'))
      void qc.invalidateQueries({ queryKey: ['admin', 'blacklist'] })
    },
  })

  const stats = [
    { label: t('admin.history.orders'), value: history?.orders.length ?? 1 },
    { label: t('track.status.delivered'), value: history?.delivered ?? 0 },
    {
      label: t('track.status.returned'),
      value: history?.returned ?? 0,
      warn: (history?.returned ?? 0) > 0,
    },
    { label: t('track.status.cancelled'), value: history?.cancelled ?? 0 },
  ]
  const others = (history?.orders ?? []).filter((o) => o.id !== order.id)

  return (
    <section aria-labelledby={`hist-${order.id}`} className="rounded-2xl border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`hist-${order.id}`} className="flex items-center gap-2 text-sm font-semibold">
          <ShieldAlert className="size-4 text-muted" aria-hidden />
          {t('admin.history.title')}
        </h3>
        <RiskBadges flags={risk.flagsFor(order)} />
      </div>
      <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-mist px-1 py-2">
            <dt className="truncate text-caption text-muted">{s.label}</dt>
            <dd className={cn('tabular text-lg font-semibold', s.warn && 'text-sale-700')}>
              {s.value}
            </dd>
          </div>
        ))}
      </dl>
      {others.length > 0 && (
        <ul className="mt-3 flex flex-col divide-y divide-line text-sm">
          {others.slice(0, 6).map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-2 py-2">
              <button
                type="button"
                onClick={() => onOpen?.(o)}
                disabled={!onOpen}
                className="min-w-0 text-start hover:underline disabled:no-underline"
              >
                <span className="tabular block font-medium" dir="ltr">
                  {o.publicCode}
                </span>
                <span className="block text-caption text-muted">
                  {formatDate(o.createdAt, lang)}, {formatPrice(o.total, lang)}
                </span>
              </button>
              <StatusBadge status={o.status} />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 border-t border-line pt-3">
        {entry ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">
              <span className="font-semibold">{t('admin.risk.blacklisted')}</span>
              {entry.reason && <span className="text-muted">: {entry.reason}</span>}
            </p>
            <Button
              size="sm"
              variant="secondary"
              loading={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {t('admin.blacklist.remove')}
            </Button>
          </div>
        ) : asking ? (
          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold" htmlFor={`reason-${order.id}`}>
              {t('admin.blacklist.reason')}
            </label>
            <Input
              id={`reason-${order.id}`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('admin.blacklist.defaultReason', { count: history?.returned ?? 0 })}
              className="h-10 text-sm"
              maxLength={200}
            />
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setAsking(false)}>
                {t('common.cancel')}
              </Button>
              <Button size="sm" loading={add.isPending} onClick={() => add.mutate()}>
                {t('admin.blacklist.add')}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            icon={<Ban className="size-4" aria-hidden />}
            onClick={() => setAsking(true)}
          >
            {t('admin.blacklist.add')}
          </Button>
        )}
        {risk.blacklistUnavailable && (
          <p className="mt-2 text-caption text-muted">{t('admin.blacklist.unavailable')}</p>
        )}
      </div>
    </section>
  )
}
