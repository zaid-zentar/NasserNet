import { RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { ApiError } from '@/lib/api/types'
import { cn } from '@/lib/utils'

import { Button } from './Button'

export function EmptyState({
  icon,
  title,
  text,
  action,
  className,
}: {
  icon: ReactNode
  title: string
  text?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'mx-auto flex max-w-md flex-col items-center px-6 py-14 text-center',
        className,
      )}
    >
      <div className="mb-5 grid size-20 place-items-center rounded-full bg-brand-50 text-brand-600 [&>svg]:size-9">
        {icon}
      </div>
      <h2 className="font-display text-h3 font-bold">{title}</h2>
      {text && <p className="mt-2 text-muted">{text}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}

export function ErrorState({
  error,
  onRetry,
  className,
}: {
  error?: unknown
  onRetry?: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const unavailable = error instanceof ApiError && error.code === 'unavailable'
  return (
    <div
      role="alert"
      className={cn(
        'mx-auto flex max-w-md flex-col items-center px-6 py-14 text-center',
        className,
      )}
    >
      <div className="mb-5 grid size-20 place-items-center rounded-full bg-sale-50 text-sale-600">
        <RefreshCw className="size-8" aria-hidden />
      </div>
      <h2 className="font-display text-h3 font-bold">{t('errors.title')}</h2>
      <p className="mt-2 text-muted">{unavailable ? t('errors.unavailable') : t('errors.text')}</p>
      {onRetry && (
        <Button variant="secondary" className="mt-6" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      )}
    </div>
  )
}
