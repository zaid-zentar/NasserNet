import { useTranslation } from 'react-i18next'

import type { Language } from '@/lib/types'

export function useLang(): Language {
  const { i18n } = useTranslation()
  const l = (i18n.resolvedLanguage ?? i18n.language ?? 'fr').slice(0, 2)
  return (['ar', 'fr', 'en'].includes(l) ? l : 'fr') as Language
}
