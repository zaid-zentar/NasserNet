import { useTranslation } from 'react-i18next'

import type { OrderStatus } from '@/lib/types'
import { cn } from '@/lib/utils'

const tone: Record<OrderStatus, string> = {
  new: 'bg-paper-3 text-ink',
  no_answer: 'bg-sale-50 text-sale-700',
  postponed: 'bg-saffron-100 text-saffron-700',
  confirmed: 'bg-brand-100 text-brand-700',
  shipped: 'bg-brand-100 text-brand-800',
  out_for_delivery: 'bg-mint-50 text-mint-700',
  delivered: 'bg-mint-600 text-paper',
  returned: 'bg-sale-600 text-paper',
  cancelled: 'bg-mist text-muted',
}

export function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const { t } = useTranslation()
  const label = t(`track.status.${status}`)
  return (
    <span
      title={label}
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-caption font-semibold',
        tone[status],
        className,
      )}
    >
      <span className="truncate">{label}</span>
    </span>
  )
}
