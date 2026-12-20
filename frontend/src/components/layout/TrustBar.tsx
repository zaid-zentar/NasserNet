import { Banknote, MessageCircle, RotateCcw, Truck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

const items = [
  { key: 'cod', icon: Banknote },
  { key: 'delivery', icon: Truck },
  { key: 'returns', icon: RotateCcw },
  { key: 'support', icon: MessageCircle },
] as const

export function TrustBar({ className, compact }: { className?: string; compact?: boolean }) {
  const { t } = useTranslation()
  return (
    <ul
      className={cn(
        'grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-line bg-line lg:grid-cols-4',
        className,
      )}
    >
      {items.map(({ key, icon: Icon }) => (
        <li
          key={key}
          className={cn('flex items-center gap-3 bg-surface', compact ? 'p-3' : 'p-4 sm:p-5')}
        >
          <span
            className={cn(
              'grid shrink-0 place-items-center rounded-2xl',
              key === 'cod' ? 'bg-mint-50 text-mint-600' : 'bg-brand-50 text-brand-600',
              compact ? 'size-10' : 'size-12',
            )}
          >
            <Icon className={compact ? 'size-5' : 'size-6'} aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-bold leading-snug sm:text-base">
              {t(`trust.${key}.title`)}
            </span>
            <span className="block text-caption text-muted sm:text-sm">
              {t(`trust.${key}.text`)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  )
}
