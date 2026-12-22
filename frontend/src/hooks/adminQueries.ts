import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { api } from '@/lib/api'
import { phoneHistories, phoneKey, riskFlags } from '@/lib/codStats'
import type { Order } from '@/lib/types'

/**
 * Every order, shared by the dashboard, orders list, call queue and blacklist.
 * Not polled: NewOrderWatcher refreshes it when the summary reports a new order,
 * so an idle admin tab does not re-read every order each minute.
 */
export const useAdminOrders = () =>
  useQuery({
    queryKey: ['admin', 'orders', 'all', ''],
    queryFn: () => api.admin.orders({}),
    staleTime: 60_000,
  })

/** Views, conversion, low stock and recommendations, computed by the backend. */
export const useDashboardInsights = () =>
  useQuery({
    queryKey: ['admin', 'dashboard', '30d'],
    queryFn: () => api.admin.dashboard('30d'),
    staleTime: 5 * 60_000,
  })

/** The saved categories: the storefront's list is cached for a minute by the CDN. */
export const useAdminCategories = () =>
  useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: () => api.admin.categories(),
    staleTime: 60_000,
  })

export const useBlacklist = () =>
  useQuery({
    queryKey: ['admin', 'blacklist'],
    queryFn: () => api.admin.blacklist(),
    enabled: api.features.blacklist,
    staleTime: 5 * 60_000,
  })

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
      blacklistUnavailable: blacklist.isError || !api.features.blacklist,
    }
  }, [orders.data, blacklist.data, blacklist.isError])
}
