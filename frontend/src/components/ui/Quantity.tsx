import { Minus, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

export function Quantity({
  value,
  max,
  onChange,
  size = 'md',
  className,
}: {
  value: number
  max: number
  onChange: (v: number) => void
  size?: 'sm' | 'md'
  className?: string
}) {
  const { t } = useTranslation()
  const btn = cn(
    'grid place-items-center rounded-full text-ink transition-colors hover:bg-mist active:scale-90 disabled:opacity-35 disabled:hover:bg-transparent',
    size === 'sm' ? 'size-8' : 'size-10',
  )
  return (
    <div
      className={cn(
        'inline-flex items-center rounded-full border border-line-strong bg-surface p-0.5',
        className,
      )}
    >
      <button
        type="button"
        className={btn}
        onClick={() => onChange(value - 1)}
        disabled={value <= 1}
        aria-label={t('product.decrease')}
      >
        <Minus className="size-4" aria-hidden />
      </button>
      <output
        aria-live="polite"
        aria-label={t('product.quantity')}
        className={cn('tabular text-center font-semibold', size === 'sm' ? 'w-7 text-sm' : 'w-9')}
      >
        {value}
      </output>
      <button
        type="button"
        className={btn}
        onClick={() => onChange(value + 1)}
        disabled={value >= max}
        aria-label={t('product.increase')}
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  )
}
