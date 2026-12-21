import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Ban,
  ExternalLink,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  PhoneCall,
  Settings,
  ShoppingCart,
} from 'lucide-react'
import { Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'

import { NotificationBell } from '@/components/admin/NotificationBell'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { Logo } from '@/components/layout/Logo'
import { IconButton } from '@/components/ui/Button'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

const NAV: { to: string; key: string; icon: LucideIcon; end?: boolean }[] = [
  { to: '/admin', key: 'dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/orders', key: 'orders', icon: ShoppingCart },
  { to: '/admin/calls', key: 'calls', icon: PhoneCall },
  { to: '/admin/blacklist', key: 'blacklist', icon: Ban },
  { to: '/admin/products', key: 'products', icon: Package },
  { to: '/admin/categories', key: 'categories', icon: FolderTree },
  { to: '/admin/reviews', key: 'reviews', icon: MessageSquare },
  { to: '/admin/settings', key: 'settings', icon: Settings },
]

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation()
  return (
    <ul className="flex flex-col gap-1">
      {NAV.map(({ to, key, icon: Icon, end }) => (
        <li key={to}>
          <NavLink
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
                isActive ? 'bg-brand-600 text-white' : 'text-ink-2 hover:bg-mist',
              )
            }
          >
            <Icon className="size-5" aria-hidden />
            {t(`admin.nav.${key}`)}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

export default function AdminLayout() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const qc = useQueryClient()
  const [menu, setMenu] = useState(false)
  const { data: session, isLoading } = useQuery({
    queryKey: ['admin', 'session'],
    queryFn: () => api.admin.session(),
  })

  const [lastPath, setLastPath] = useState(location.pathname)
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname)
    setMenu(false)
  }

  if (isLoading)
    return (
      <div className="grid min-h-dvh place-items-center">
        <Skeleton className="h-10 w-40" />
      </div>
    )
  if (!session) return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />

  const logout = async () => {
    await api.admin.logout()
    qc.removeQueries({ queryKey: ['admin'] })
    navigate('/admin/login', { replace: true })
  }

  const current = NAV.find((n) =>
    n.end ? location.pathname === n.to : location.pathname.startsWith(n.to),
  )

  return (
    <div className="min-h-dvh bg-mist lg:grid lg:grid-cols-[16rem_1fr]">
      <a
        href="#admin-main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-[70] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white"
      >
        {t('common.skip')}
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col border-e border-line bg-surface p-4 lg:flex">
        <div className="px-2 py-2">
          <Logo />
        </div>
        <nav aria-label={t('admin.title')} className="mt-6 flex-1">
          <NavList />
        </nav>
        <div className="flex flex-col gap-1 border-t border-line pt-3">
          <Link
            to="/"
            className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm text-muted hover:bg-mist hover:text-ink"
          >
            <ExternalLink className="size-4" aria-hidden />
            {t('admin.nav.viewStore')}
          </Link>
          <button
            type="button"
            onClick={logout}
            className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm text-muted hover:bg-mist hover:text-ink"
          >
            <LogOut className="size-4 flip-rtl" aria-hidden />
            {t('admin.logout')}
          </button>
          <p className="truncate px-3 pt-2 text-caption text-subtle">{session.email}</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-surface/95 px-4 backdrop-blur sm:px-6">
          <IconButton
            label={t('common.menu')}
            onClick={() => setMenu(true)}
            className="-ms-2 lg:hidden"
          >
            <Menu className="size-6" aria-hidden />
          </IconButton>
          <h1 className="font-display text-h3">
            {current ? t(`admin.nav.${current.key}`) : t('admin.title')}
          </h1>
          <div className="ms-auto flex items-center gap-1">
            <LanguageSwitcher />
            <NotificationBell />
          </div>
        </header>
        <main id="admin-main" tabIndex={-1} className="flex-1 p-4 outline-none sm:p-6 lg:p-8">
          <Suspense fallback={<Skeleton className="h-64 w-full rounded-3xl" />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <Sheet open={menu} onClose={() => setMenu(false)} side="start" title={<Logo />}>
        <nav aria-label={t('admin.title')} className="p-4">
          <NavList onNavigate={() => setMenu(false)} />
          <div className="mt-4 flex flex-col gap-1 border-t border-line pt-3">
            <Link
              to="/"
              className="flex h-11 items-center gap-3 rounded-xl px-3 text-sm text-muted hover:bg-mist"
            >
              <ExternalLink className="size-4" aria-hidden />
              {t('admin.nav.viewStore')}
            </Link>
            <button
              type="button"
              onClick={logout}
              className="flex h-11 items-center gap-3 rounded-xl px-3 text-sm text-muted hover:bg-mist"
            >
              <LogOut className="size-4 flip-rtl" aria-hidden />
              {t('admin.logout')}
            </button>
          </div>
        </nav>
      </Sheet>
    </div>
  )
}
