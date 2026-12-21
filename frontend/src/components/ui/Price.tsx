import { useTranslation } from 'react-i18next'

import { useLang } from '@/hooks/useLang'
import { formatPrice } from '@/lib/formatters'
import { cn } from '@/lib/utils'

export function Price({
  value,
  before,
  size = 'md',
  className,
}: {
  value: number
  before?: number
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const lang = useLang()
  const { t } = useTranslation()
  const onSale = before != null && before > value
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5', className)}>
      <span
        className={cn(
          'tabular font-medium whitespace-nowrap',
          onSale ? 'text-sale-600' : 'text-ink',
          size === 'lg' ? 'text-price-lg' : size === 'md' ? 'text-price' : 'text-base',
        )}
      >
        <span className="sr-only">{onSale ? t('product.now', { price: '' }) : ''}</span>
        {formatPrice(value, lang)}
      </span>
      {onSale && (
        <s
          className={cn(
            'tabular whitespace-nowrap text-muted',
            size === 'lg' ? 'text-base' : 'text-sm',
          )}
        >
          <span className="sr-only">{t('product.was', { price: '' })}</span>
          {formatPrice(before, lang)}
        </s>
      )}
    </span>
  )
}

export function DiscountBadge({ percent, className }: { percent: number; className?: string }) {
  const { t } = useTranslation()
  if (percent <= 0) return null
  return (
    <span
      className={cn(
        'tabular inline-flex items-center rounded-full bg-surface px-2.5 py-1 text-caption font-medium text-sale-600 shadow-xs',
        className,
      )}
    >
      {t('product.off', { percent })}
    </span>
  )
}
