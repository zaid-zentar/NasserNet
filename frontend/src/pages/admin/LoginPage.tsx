import { useMutation } from '@tanstack/react-query'
import { Lock } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation } from 'react-router-dom'

import { SESSION_EXPIRED_KEY, useAuth } from '@/components/auth/context'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { Logo } from '@/components/layout/Logo'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { ApiError } from '@/lib/api'
import { USE_MOCK } from '@/lib/env'

function takeExpiredFlag(): boolean {
  try {
    const expired = sessionStorage.getItem(SESSION_EXPIRED_KEY) === '1'
    sessionStorage.removeItem(SESSION_EXPIRED_KEY)
    return expired
  } catch {
    return false
  }
}

function loginError(t: (k: string) => string, error: unknown): string {
  if (!(error instanceof ApiError)) return t('admin.login.error')
  if (error.reason === 'too_many_requests') return t('admin.login.tooMany')
  if (error.reason === 'network') return t('errors.reason.network')
  if (error.code === 'unavailable') return t('admin.login.unavailable')
  return t('admin.login.error')
}

/** Email and password only. There is no sign-up: admins are created in Firebase. */
export default function LoginPage() {
  const { t } = useTranslation()
  const location = useLocation()
  const { state, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [expired] = useState(takeExpiredFlag)
  useDocumentMeta(t('admin.login.title'))
  const login = useMutation({ mutationFn: () => signIn(email, password) })

  // Signed in (by this form or an earlier visit): go on. ProtectedRoute shows
  // "not authorized" to an account without the admin claim.
  if (state.status === 'signedIn') {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from.startsWith('/admin') ? from : '/admin'} replace />
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!login.isPending) login.mutate()
  }
  const errorId = 'login-error'
  return (
    <main className="relative grid min-h-dvh place-items-center bg-mist p-4">
      <LanguageSwitcher className="absolute end-4 top-4" />
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <form
          onSubmit={submit}
          noValidate
          aria-describedby={login.isError ? errorId : undefined}
          className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-8"
        >
          <div className="mb-1 flex items-center gap-2">
            <Lock className="size-5 text-brand-600" aria-hidden />
            <h1 className="font-display text-h3">{t('admin.login.title')}</h1>
          </div>
          {expired && !login.isError && (
            <p role="status" className="rounded-xl bg-saffron-100 p-3 text-sm font-medium text-ink">
              {t('admin.login.expired')}
            </p>
          )}
          <Field label={t('admin.login.email')}>
            {(p) => (
              <Input
                {...p}
                type="email"
                name="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                dir="ltr"
              />
            )}
          </Field>
          <Field label={t('admin.login.password')}>
            {(p) => (
              <Input
                {...p}
                type="password"
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                dir="ltr"
              />
            )}
          </Field>
          {login.isError && (
            <p
              id={errorId}
              role="alert"
              className="rounded-xl bg-sale-50 p-3 text-sm font-medium text-danger"
            >
              {loginError(t, login.error)}
            </p>
          )}
          <Button
            type="submit"
            size="lg"
            block
            loading={login.isPending || state.status === 'loading'}
            disabled={!email || !password}
          >
            {login.isPending ? t('admin.login.submitting') : t('admin.login.submit')}
          </Button>
          {USE_MOCK && (
            <p className="text-center text-caption text-muted">{t('admin.login.mockHint')}</p>
          )}
        </form>
      </div>
    </main>
  )
}
