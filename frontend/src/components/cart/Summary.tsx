import { Truck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useTotals } from '@/hooks/useTotals'
import { useLang } from '@/hooks/useLang'
import { formatPrice } from '@/lib/formatters'
import { cn } from '@/lib/utils'

export function FreeDeliveryProgress({
  subtotal,
  className,
}: {
  subtotal: number
  className?: string
}) {
  const { t } = useTranslation()
  const lang = useLang()
  const { threshold, left } = useTotals(subtotal)
  const pct = Math.min(100, (subtotal / threshold) * 100)
  return (
    <div className={cn('rounded-2xl bg-mist p-3.5', className)}>
      <p className="flex items-center gap-2 text-sm font-medium">
        <Truck
          className={cn('size-4 shrink-0', left === 0 ? 'text-mint-600' : 'text-brand-600')}
          aria-hidden
        />
        {left === 0
          ? t('cart.freeUnlocked')
          : t('cart.freeLeft', { amount: formatPrice(left, lang) })}
      </p>
      <div
        className="mt-2.5 h-2 overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={threshold}
        aria-valuenow={Math.min(subtotal, threshold)}
        aria-label={t('cart.delivery')}
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-500',
            left === 0 ? 'bg-mint-600' : 'bg-ink',
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

export function TotalsTable({ subtotal, className }: { subtotal: number; className?: string }) {
  const { t } = useTranslation()
  const lang = useLang()
  const { delivery, total } = useTotals(subtotal)
  return (
    <dl className={cn('flex flex-col gap-2 text-sm', className)}>
      <div className="flex justify-between">
        <dt className="text-muted">{t('cart.subtotal')}</dt>
        <dd className="tabular font-medium">{formatPrice(subtotal, lang)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-muted">{t('cart.delivery')}</dt>
        <dd className={cn('tabular font-medium', delivery === 0 && 'text-mint-600')}>
          {delivery === 0 ? t('common.free') : formatPrice(delivery, lang)}
        </dd>
      </div>
      <div className="mt-1 flex items-baseline justify-between border-t border-line pt-3">
        <dt className="text-base font-semibold">{t('cart.total')}</dt>
        <dd className="tabular text-price-lg font-semibold">{formatPrice(total, lang)}</dd>
      </div>
    </dl>
  )
}
