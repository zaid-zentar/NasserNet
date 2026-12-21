import type { OrderStatus } from '@/lib/types'

/** Order statuses in the order the admin works through them. */
export const ORDER_STATUSES: OrderStatus[] = [
  'new',
  'no_answer',
  'postponed',
  'confirmed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'returned',
  'cancelled',
]
