import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

/** Read-only star rating; partial stars are drawn with a clipped overlay. */
export function Stars({
  value,
  size = 14,
  className,
}: {
  value: number
  size?: number
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <span
      role="img"
      aria-label={t('product.rating', { rating: value.toFixed(1) })}
      className={cn('inline-flex items-center gap-0.5', className)}
    >
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i))
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <Star
              aria-hidden
              className="absolute inset-0 text-line-strong"
              fill="currentColor"
              strokeWidth={0}
              style={{ width: size, height: size }}
            />
            <span
              className="absolute inset-y-0 start-0 overflow-hidden"
              style={{ width: `${fill * 100}%` }}
            >
              <Star
                aria-hidden
                className="text-saffron-400"
                fill="currentColor"
                strokeWidth={0}
                style={{ width: size, height: size }}
              />
            </span>
          </span>
        )
      })}
    </span>
  )
}
