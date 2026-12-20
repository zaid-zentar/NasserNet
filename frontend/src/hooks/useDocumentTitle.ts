import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

/** Sets the tab title and meta description for the current page. */
export function useDocumentMeta(title?: string, description?: string) {
  const { t } = useTranslation()
  useEffect(() => {
    document.title = title ? `${title} | ${t('common.store')}` : t('meta.title')
    const meta = document.querySelector('meta[name="description"]')
    meta?.setAttribute('content', description ?? t('meta.description'))
  }, [title, description, t])
}
