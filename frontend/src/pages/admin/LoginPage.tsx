import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Lock } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'

import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { Logo } from '@/components/layout/Logo'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { api, ApiError } from '@/lib/api'
import { USE_MOCK } from '@/lib/env'

export default function LoginPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const qc = useQueryClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  useDocumentMeta(t('admin.login.title'))
  const login = useMutation({
    mutationFn: () => api.admin.login(email, password),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'session'] })
      navigate((location.state as { from?: string } | null)?.from ?? '/admin', { replace: true })
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    login.mutate()
  }
  return (
    <div className="relative grid min-h-dvh place-items-center bg-mist p-4">
      <LanguageSwitcher className="absolute end-4 top-4" />
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <form
          onSubmit={submit}
          className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-8"
        >
          <div className="mb-1 flex items-center gap-2">
            <Lock className="size-5 text-brand-600" aria-hidden />
            <h1 className="font-display text-h3">{t('admin.login.title')}</h1>
          </div>
          <Field label={t('admin.login.email')}>
            {(p) => (
              <Input
                {...p}
                type="email"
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
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                dir="ltr"
              />
            )}
          </Field>
          {login.isError && (
            <p role="alert" className="rounded-xl bg-sale-50 p-3 text-sm font-medium text-danger">
              {login.error instanceof ApiError && login.error.message === 'not_admin'
                ? t('admin.login.notAdmin')
                : login.error instanceof ApiError && login.error.code === 'unavailable'
                  ? t('admin.login.unavailable')
                  : t('admin.login.error')}
            </p>
          )}
          <Button type="submit" size="lg" block loading={login.isPending}>
            {login.isPending ? t('admin.login.submitting') : t('admin.login.submit')}
          </Button>
          {USE_MOCK && (
            <p className="text-center text-caption text-muted">{t('admin.login.mockHint')}</p>
          )}
        </form>
      </div>
    </div>
  )
}
