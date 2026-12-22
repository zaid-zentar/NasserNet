import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Ban, ShieldCheck, Trash2 } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { Panel } from '@/components/admin/Panel'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { Skeleton } from '@/components/ui/Skeleton'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useBlacklist, useRisk } from '@/hooks/adminQueries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { api, ApiError, errorMessage } from '@/lib/api'
import { phoneKey } from '@/lib/codStats'
import { formatDate, normalizeMoroccanPhone } from '@/lib/formatters'

/** Phones refusing this many parcels or more are suggested for the blacklist. */
const SUGGEST_AT = 2

export default function BlacklistPage() {
  const { t } = useTranslation()
  const lang = useLang()
  useDocumentMeta(t('admin.nav.blacklist'))
  const qc = useQueryClient()
  const list = useBlacklist()
  const risk = useRisk()
  const [phone, setPhone] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string>()

  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin', 'blacklist'] })
  const add = useMutation({
    mutationFn: (input: { phone: string; reason: string }) => api.admin.addToBlacklist(input),
    onSuccess: () => {
      toast.success(t('admin.blacklist.added'))
      setPhone('')
      setReason('')
      refresh()
    },
    onError: (e) =>
      setError(
        e instanceof ApiError && e.message === 'already_blacklisted'
          ? t('admin.blacklist.exists')
          : errorMessage(t, e),
      ),
  })
  const remove = useMutation({
    mutationFn: (id: string) => api.admin.removeFromBlacklist(id),
    onSuccess: () => {
      toast.success(t('admin.blacklist.removed'))
      refresh()
    },
    onError: (e) => toast.error(errorMessage(t, e)),
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const normalized = normalizeMoroccanPhone(phone)
    if (!normalized) return setError(t('checkout.errors.phone'))
    setError(undefined)
    add.mutate({ phone: normalized, reason: reason.trim() })
  }

  const suggestions = [...risk.histories.values()]
    .filter((h) => h.returned >= SUGGEST_AT && !risk.blacklisted.has(h.phone))
    .sort((a, b) => b.returned - a.returned)

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="flex flex-col gap-5">
        <Panel title={t('admin.nav.blacklist')}>
          <p className="mb-4 text-sm text-muted">{t('admin.blacklist.text')}</p>
          {list.isError ? (
            <ErrorState error={list.error} onRetry={() => void list.refetch()} />
          ) : list.isLoading ? (
            <Skeleton className="h-32" />
          ) : list.data?.length === 0 ? (
            <EmptyState icon={<ShieldCheck aria-hidden />} title={t('admin.blacklist.empty')} />
          ) : (
            <ul className="divide-y divide-line">
              {list.data?.map((b) => {
                const h = risk.histories.get(phoneKey(b.phone))
                return (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="tabular font-semibold" dir="ltr">
                        {b.phone}
                      </p>
                      <p className="text-sm text-ink-2">{b.reason || '—'}</p>
                      <p className="text-caption text-muted">
                        {formatDate(b.createdAt, lang)}
                        {h &&
                          `, ${t('admin.blacklist.record', { orders: h.orders.length, returned: h.returned })}`}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Trash2 className="size-4" aria-hidden />}
                      loading={remove.isPending && remove.variables === b.id}
                      onClick={() => remove.mutate(b.id)}
                    >
                      {t('admin.blacklist.remove')}
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>

        <Panel title={t('admin.blacklist.suggested')}>
          <p className="mb-3 text-sm text-muted">
            {t('admin.blacklist.suggestedText', { count: SUGGEST_AT })}
          </p>
          {suggestions.length === 0 ? (
            <p className="text-sm text-muted">{t('admin.blacklist.noSuggestions')}</p>
          ) : (
            <ul className="divide-y divide-line">
              {suggestions.map((h) => (
                <li
                  key={h.phone}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="font-semibold">{h.orders[0]?.customer.fullName}</p>
                    <p className="tabular text-sm text-muted" dir="ltr">
                      {h.phone}
                    </p>
                    <p className="text-caption text-sale-700">
                      {t('admin.blacklist.record', {
                        orders: h.orders.length,
                        returned: h.returned,
                      })}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    icon={<Ban className="size-4" aria-hidden />}
                    loading={add.isPending && add.variables?.phone === h.phone}
                    onClick={() =>
                      add.mutate({
                        phone: h.phone,
                        reason: t('admin.blacklist.defaultReason', { count: h.returned }),
                      })
                    }
                  >
                    {t('admin.blacklist.add')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title={t('admin.blacklist.addTitle')} className="xl:sticky xl:top-20 xl:self-start">
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <Field label={t('checkout.phone')} error={error}>
            {(p) => (
              <Input
                {...p}
                type="tel"
                inputMode="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="06 12 34 56 78"
                className="h-11"
              />
            )}
          </Field>
          <Field label={t('admin.blacklist.reason')}>
            {(p) => (
              <Input
                {...p}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={200}
                className="h-11"
              />
            )}
          </Field>
          <Button
            type="submit"
            loading={add.isPending}
            icon={<Ban className="size-4" aria-hidden />}
          >
            {t('admin.blacklist.add')}
          </Button>
        </form>
      </Panel>
    </div>
  )
}
