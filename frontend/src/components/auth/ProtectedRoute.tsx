import { LogOut, ShieldAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useLocation } from 'react-router-dom'

import { Logo } from '@/components/layout/Logo'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'

import { useAuth } from './context'

function NotAuthorized({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  const { t } = useTranslation()
  useDocumentMeta(t('admin.denied.title'))
  return (
    <main className="grid min-h-dvh place-items-center bg-mist p-4">
      <div
        role="alert"
        className="flex w-full max-w-md flex-col items-center gap-4 rounded-3xl border border-line bg-surface p-8 text-center shadow-card"
      >
        <Logo />
        <span className="grid size-16 place-items-center rounded-full bg-sale-50 text-sale-600">
          <ShieldAlert className="size-8" aria-hidden />
        </span>
        <h1 className="font-display text-h3">{t('admin.denied.title')}</h1>
        <p className="text-muted">{t('admin.denied.text', { email })}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            variant="secondary"
            onClick={onSignOut}
            icon={<LogOut className="size-4 flip-rtl" aria-hidden />}
          >
            {t('admin.logout')}
          </Button>
          <Link
            to="/"
            className="inline-flex h-11 items-center rounded-full px-5 text-sm font-semibold text-ink hover:bg-mist"
          >
            {t('admin.nav.viewStore')}
          </Link>
        </div>
      </div>
    </main>
  )
}

/** Renders the admin only for a signed-in user with the `admin` custom claim. */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { state, signOut } = useAuth()
  const location = useLocation()
  if (state.status === 'loading')
    return (
      <div className="grid min-h-dvh place-items-center" aria-busy="true">
        <Skeleton className="h-10 w-40" />
      </div>
    )
  if (state.status === 'signedOut')
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />
  if (!state.isAdmin) return <NotAuthorized email={state.email} onSignOut={() => void signOut()} />
  return children
}
