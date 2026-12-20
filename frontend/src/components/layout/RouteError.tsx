import { AlertTriangle } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/Button'

/** Shown when a route throws while rendering (including a failed chunk load). */
export function RouteError() {
  const { t } = useTranslation()
  return (
    <div role="alert" className="grid min-h-dvh place-items-center p-6 text-center">
      <div className="max-w-sm">
        <div className="mx-auto mb-5 grid size-20 place-items-center rounded-full bg-sale-50 text-sale-600">
          <AlertTriangle className="size-9" aria-hidden />
        </div>
        <h1 className="font-display text-h2 font-bold">{t('errors.title')}</h1>
        <p className="mt-2 text-muted">{t('errors.boundary')}</p>
        <Button className="mt-6" onClick={() => window.location.reload()}>
          {t('errors.reload')}
        </Button>
      </div>
    </div>
  )
}
