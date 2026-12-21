import { Banknote, MessageCircle, RotateCcw, Truck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

const items = [
  { key: 'cod', icon: Banknote },
  { key: 'delivery', icon: Truck },
  { key: 'returns', icon: RotateCcw },
  { key: 'support', icon: MessageCircle },
] as const

/** The store's four promises, set as plain facts between hairlines. */
export function TrustBar({ className, compact }: { className?: string; compact?: boolean }) {
  const { t } = useTranslation()
  return (
    <ul
      className={cn(
        'grid grid-cols-2 border-y border-line lg:grid-cols-4',
        compact && 'rounded-2xl border bg-surface',
        className,
      )}
    >
      {items.map(({ key, icon: Icon }, i) => (
        <li
          key={key}
          className={cn(
            'flex min-w-0 flex-col gap-1',
            compact ? 'p-4' : 'px-1 py-6 sm:px-6 sm:py-8',
            i % 2 === 1 && 'border-s border-line',
            i === 2 && 'max-lg:border-t lg:border-s',
            i === 3 && 'max-lg:border-t',
          )}
        >
          <span className="flex items-center gap-2 text-sm font-medium text-ink sm:text-base">
            <Icon
              className={cn(
                'size-[1.125rem] shrink-0',
                key === 'cod' ? 'text-mint-600' : 'text-muted',
              )}
              strokeWidth={1.5}
              aria-hidden
            />
            {t(`trust.${key}.title`)}
          </span>
          <span className="text-caption text-muted sm:text-sm">{t(`trust.${key}.text`)}</span>
        </li>
      ))}
    </ul>
  )
}
