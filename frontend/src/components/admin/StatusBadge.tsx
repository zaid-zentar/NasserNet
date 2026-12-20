import { useTranslation } from 'react-i18next'

import type { OrderStatus } from '@/lib/types'
import { cn } from '@/lib/utils'

const tone: Record<OrderStatus, string> = {
  new: 'bg-brand-50 text-brand-700',
  confirmed: 'bg-saffron-100 text-saffron-700',
  shipped: 'bg-brand-100 text-brand-800',
  delivered: 'bg-mint-50 text-mint-700',
  cancelled: 'bg-mist text-muted',
  no_answer: 'bg-sale-50 text-sale-700',
}

export function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-caption font-semibold',
        tone[status],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {t(`track.status.${status}`)}
    </span>
  )
}
