import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { api } from '@/lib/api'
import { phoneHistories, phoneKey, riskFlags } from '@/lib/codStats'
import type { Order } from '@/lib/types'

/** Every order, shared by the dashboard, orders list, call queue and blacklist. */
export const useAdminOrders = () =>
  useQuery({
    queryKey: ['admin', 'orders', 'all', ''],
    queryFn: () => api.admin.orders({}),
    refetchInterval: 60_000,
  })

export const useBlacklist = () =>
  useQuery({ queryKey: ['admin', 'blacklist'], queryFn: () => api.admin.blacklist() })

/** Phone histories and fraud flags built from the real orders and blacklist. */
export function useRisk() {
  const orders = useAdminOrders()
  const blacklist = useBlacklist()
  return useMemo(() => {
    const histories = phoneHistories(orders.data ?? [])
    const blacklisted = new Set((blacklist.data ?? []).map((b) => phoneKey(b.phone)))
    return {
      histories,
      blacklisted,
      blacklistEntry: (phone: string) =>
        blacklist.data?.find((b) => phoneKey(b.phone) === phoneKey(phone)),
      historyFor: (order: Order) => histories.get(phoneKey(order.customer.phone)),
      flagsFor: (order: Order) =>
        riskFlags(order, histories.get(phoneKey(order.customer.phone)), blacklisted),
      blacklistUnavailable: blacklist.isError,
    }
  }, [orders.data, blacklist.data, blacklist.isError])
}
