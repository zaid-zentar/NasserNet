import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, MessageSquare, PackageMinus, ShoppingCart } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { useLang } from '@/hooks/useLang'
import { api, type AdminNotification } from '@/lib/api'
import { formatDate } from '@/lib/formatters'
import { cn } from '@/lib/utils'

const icons = { order: ShoppingCart, review: MessageSquare, stock: PackageMinus }
const targets: Record<AdminNotification['kind'], string> = {
  order: '/admin/orders',
  review: '/admin/reviews',
  stock: '/admin/products',
}

export function NotificationBell() {
  const { t } = useTranslation()
  const lang = useLang()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const { data = [] } = useQuery({
    queryKey: ['admin', 'notifications'],
    queryFn: () => api.admin.notifications(),
    refetchInterval: 30_000,
  })
  const markRead = useMutation({
    mutationFn: () => api.admin.markNotificationsRead(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'notifications'] }),
  })
  const unread = data.filter((n) => !n.read).length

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
    <div ref={root} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={t('admin.notifications.open', { count: unread })}
        onClick={() => setOpen((o) => !o)}
        className="relative grid size-10 place-items-center rounded-full hover:bg-mist"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span className="tabular absolute end-1 top-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-sale-600 px-1 text-[0.65rem] font-bold text-white ring-2 ring-surface">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute end-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-bold">{t('admin.notifications.title')}</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markRead.mutate()}
                className="text-sm font-semibold text-brand-700 hover:underline"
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
                      navigate(targets[n.kind])
                    }}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-mist',
                      !n.read && 'bg-brand-50/60',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 grid size-8 shrink-0 place-items-center rounded-full',
                        n.kind === 'stock'
                          ? 'bg-sale-50 text-sale-600'
                          : 'bg-brand-50 text-brand-600',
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
                    {!n.read && (
                      <span
                        className="mt-2 size-2 shrink-0 rounded-full bg-brand-600"
                        aria-hidden
                      />
                    )}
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
