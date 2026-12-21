import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Field'
import { useLang } from '@/hooks/useLang'
import { api } from '@/lib/api'
import { formatPrice, pick } from '@/lib/formatters'
import type { QuantityOffer } from '@/lib/types'

/** Rows of "N units for X MAD". Invalid rows are flagged, not silently dropped. */
export function QuantityOffersEditor({
  value,
  onChange,
  unitPrice,
}: {
  value: QuantityOffer[]
  onChange: (v: QuantityOffer[]) => void
  unitPrice: number
}) {
  const { t } = useTranslation()
  const lang = useLang()
  const set = (i: number, patch: Partial<QuantityOffer>) =>
    onChange(value.map((o, j) => (j === i ? { ...o, ...patch } : o)))
  return (
    <div className="flex flex-col gap-3">
      <p className="text-caption text-muted">{t('admin.offers.hint')}</p>
      {value.map((o, i) => {
        const full = o.qty * unitPrice
        const bad = o.qty < 2 || o.price <= 0 || (unitPrice > 0 && o.price >= full)
        return (
          <div key={i} className="flex flex-col gap-1">
            <div className="flex items-end gap-2">
              <label className="flex w-24 flex-col gap-1 text-caption font-semibold">
                {t('admin.offers.qty')}
                <Input
                  type="number"
                  min={2}
                  inputMode="numeric"
                  value={o.qty || ''}
                  onChange={(e) => set(i, { qty: Number(e.target.value) })}
                  className="h-10 text-sm"
                />
              </label>
              <label className="flex flex-1 flex-col gap-1 text-caption font-semibold">
                {t('admin.offers.price')}
                <Input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={o.price || ''}
                  onChange={(e) => set(i, { price: Number(e.target.value) })}
                  className="h-10 text-sm"
                  aria-invalid={bad || undefined}
                />
              </label>
              <button
                type="button"
                onClick={() => onChange(value.filter((_, j) => j !== i))}
                aria-label={t('admin.offers.remove', { n: i + 1 })}
                className="grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-mist hover:text-ink"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </div>
            <p className={bad ? 'text-caption text-danger' : 'text-caption text-muted'}>
              {bad
                ? t('admin.offers.invalid', { full: formatPrice(full, lang) })
                : t('admin.offers.saving', { amount: formatPrice(full - o.price, lang) })}
            </p>
          </div>
        )
      })}
      {value.length < 3 && (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="self-start"
          icon={<Plus className="size-4" aria-hidden />}
          onClick={() => {
            const qty = (value.at(-1)?.qty ?? 1) + 1
            onChange([...value, { qty, price: Math.round(qty * unitPrice * 0.9) }])
          }}
        >
          {t('admin.offers.add')}
        </Button>
      )}
    </div>
  )
}

/** Up to three products shown as "Frequently bought together" on this product's page. */
export function BoughtTogetherPicker({
  value,
  onChange,
  productId,
}: {
  value: string[]
  onChange: (v: string[]) => void
  productId?: string
}) {
  const { t } = useTranslation()
  const lang = useLang()
  const [pick_, setPick] = useState('')
  const { data: products } = useQuery({
    queryKey: ['admin', 'products', '', ''],
    queryFn: () => api.admin.products({}),
  })
  const options = (products ?? []).filter((p) => p.id !== productId && !value.includes(p.id))
  return (
    <div className="flex flex-col gap-3">
      <p className="text-caption text-muted">{t('admin.bundle.hint')}</p>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((id) => {
            const p = products?.find((x) => x.id === id)
            return (
              <li
                key={id}
                className="inline-flex items-center gap-1 rounded-full bg-mist py-1 ps-3 pe-1 text-sm"
              >
                {p ? pick(p.title, lang) : id}
                <button
                  type="button"
                  onClick={() => onChange(value.filter((x) => x !== id))}
                  aria-label={t('admin.bundle.remove', { name: p ? pick(p.title, lang) : id })}
                  className="grid size-6 place-items-center rounded-full hover:bg-line"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {value.length < 3 && (
        <div className="flex gap-2">
          <Select
            value={pick_}
            onChange={(e) => setPick(e.target.value)}
            className="h-10 flex-1 text-sm"
            aria-label={t('admin.bundle.choose')}
          >
            <option value="">{t('admin.bundle.choose')}</option>
            {options.map((p) => (
              <option key={p.id} value={p.id}>
                {pick(p.title, lang)}
              </option>
            ))}
          </Select>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={!pick_}
            onClick={() => {
              onChange([...value, pick_])
              setPick('')
            }}
          >
            {t('common.add')}
          </Button>
        </div>
      )}
    </div>
  )
}
