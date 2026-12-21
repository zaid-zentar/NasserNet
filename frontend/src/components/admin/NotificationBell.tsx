import { useQuery } from '@tanstack/react-query'
import { Bell, MessageSquare, PackageMinus, ShoppingCart, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { useLang } from '@/hooks/useLang'
import { api, type AdminNotification } from '@/lib/api'
import { formatDate, pick } from '@/lib/formatters'
import { cn } from '@/lib/utils'
import { newOrders, useNewOrders } from '@/store/newOrdersStore'

const icons = { order: ShoppingCart, review: MessageSquare, stock: PackageMinus }
const SEEN_KEY = 'nn-admin-notifications-seen'
const LOW_STOCK = 3

const readSeen = () => Number(localStorage.getItem(SEEN_KEY) ?? 0)
const targets: Record<AdminNotification['kind'], string> = {
  order: '/admin/orders',
  review: '/admin/reviews',
  stock: '/admin/products',
}

export function NotificationBell() {
  const { t } = useTranslation()
  const lang = useLang()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(readSeen)
  const root = useRef<HTMLDivElement>(null)
  // New orders come from the 15-second summary poll (NewOrderWatcher); reviews
  // to moderate and low stock from the admin lists.
  const fresh = useNewOrders()
  const reviews = useQuery({
    queryKey: ['admin', 'reviews', 'pending'],
    queryFn: () => api.admin.reviews('pending'),
    staleTime: 60_000,
  })
  const products = useQuery({
    queryKey: ['admin', 'products', '', ''],
    queryFn: () => api.admin.products({}),
    staleTime: 60_000,
  })
  const data = useMemo<AdminNotification[]>(() => {
    const list: Omit<AdminNotification, 'read'>[] = [
      ...fresh.unseen.slice(0, 6).map((o) => ({
        id: `o-${o.id}`,
        kind: 'order' as const,
        refId: o.id,
        title: `${o.publicCode} (${o.customerName})`,
        createdAt: o.createdAt,
      })),
      ...(reviews.data ?? []).slice(0, 4).map((r) => ({
        id: `r-${r.id}`,
        kind: 'review' as const,
        refId: r.id,
        title: r.authorName,
        createdAt: r.createdAt,
      })),
      ...(products.data ?? [])
        .filter((p) => p.isActive && p.stock <= LOW_STOCK)
        .slice(0, 4)
        .map((p) => ({
          id: `p-${p.id}`,
          kind: 'stock' as const,
          refId: p.id,
          title: pick(p.title, lang),
          createdAt: p.updatedAt,
        })),
    ]
    return list
      .map((n) => ({ ...n, read: n.kind !== 'order' && Date.parse(n.createdAt) <= seen }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [fresh.unseen, reviews.data, products.data, seen, lang])
  const markRead = {
    mutate: () => {
      const now = Date.now()
      localStorage.setItem(SEEN_KEY, String(now))
      setSeen(now)
      newOrders.markSeen()
    },
  }
  // Every order that arrived counts, even past the few listed.
  const unread =
    data.filter((n) => !n.read && n.kind !== 'order').length +
    Math.max(fresh.unseenCount, fresh.unseen.length)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={root} className="relative flex items-center">
      <button
        type="button"
        onClick={newOrders.toggleMuted}
        aria-pressed={fresh.muted}
        aria-label={fresh.muted ? t('admin.newOrders.unmute') : t('admin.newOrders.mute')}
        title={fresh.muted ? t('admin.newOrders.unmute') : t('admin.newOrders.mute')}
        className="grid size-10 place-items-center rounded-full hover:bg-mist"
      >
        {fresh.muted ? (
          <VolumeX className="size-5 text-muted" aria-hidden />
        ) : (
          <Volume2 className="size-5" aria-hidden />
        )}
      </button>
      <button
        type="button"
        data-testid="notification-bell"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={t('admin.notifications.open', { count: unread })}
        onClick={() => setOpen((o) => !o)}
        className="relative grid size-10 place-items-center rounded-full hover:bg-mist"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span
            data-testid="notification-count"
            className="tabular absolute end-1 top-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-sale-600 px-1 text-[0.65rem] font-semibold text-white ring-2 ring-surface"
          >
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute end-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-semibold">{t('admin.notifications.title')}</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markRead.mutate()}
                className="text-sm font-semibold text-ink hover:underline"
              >
                {t('admin.notifications.markRead')}
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto p-1.5">
            {data.length === 0 && (
              <li className="px-3 py-6 text-center text-sm text-muted">
                {t('admin.notifications.empty')}
              </li>
            )}
            {data.map((n) => {
              const Icon = icons[n.kind]
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      if (n.kind === 'order') newOrders.markSeen()
                      navigate(targets[n.kind])
                    }}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-mist',
                      !n.read && 'bg-paper-2',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 grid size-8 shrink-0 place-items-center rounded-full',
                        n.kind === 'stock' ? 'bg-sale-50 text-sale-600' : 'bg-paper-3 text-ink',
                      )}
                    >
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {t(`admin.notifications.${n.kind}`, { title: n.title })}
                      </span>
                      <span className="block text-caption text-muted">
                        {formatDate(n.createdAt, lang, true)}
                      </span>
                    </span>
                    {!n.read && <span className="sr-only">{t('admin.notifications.unread')}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
