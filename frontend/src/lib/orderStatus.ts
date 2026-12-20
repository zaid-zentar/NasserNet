import type { OrderStatus } from '@/lib/types'

/** Order statuses in the order the admin works through them. */
export const ORDER_STATUSES: OrderStatus[] = [
  'new',
  'confirmed',
  'shipped',
  'delivered',
  'no_answer',
  'cancelled',
]
