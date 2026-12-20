import i18n, { type BackendModule } from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'

import type { Language } from '@/lib/types'

export const LANGUAGES: Language[] = ['ar', 'fr', 'en']
export const RTL_LANGUAGES = new Set<Language>(['ar'])

/** Loads only the active locale file, as its own small chunk. */
const lazyLocales: BackendModule = {
  type: 'backend',
  init() {},
  read(lng, _ns, callback) {
    import(`./locales/${lng}.json`)
      .then((mod: { default: object }) => callback(null, mod.default))
      .catch((err: Error) => callback(err, false))
  },
}

export function applyDocumentLanguage(lng: string) {
  const lang = (LANGUAGES.includes(lng as Language) ? lng : 'fr') as Language
  const html = document.documentElement
  html.lang = lang
  html.dir = RTL_LANGUAGES.has(lang) ? 'rtl' : 'ltr'
}

i18n.on('languageChanged', applyDocumentLanguage)

void i18n
  .use(lazyLocales)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    supportedLngs: LANGUAGES,
    fallbackLng: 'fr',
    load: 'languageOnly',
    nonExplicitSupportedLngs: true,
    interpolation: { escapeValue: false },
    returnObjects: false,
    detection: {
      order: ['querystring', 'localStorage', 'navigator'],
      lookupQuerystring: 'lang',
      lookupLocalStorage: 'nn-lang',
      caches: ['localStorage'],
    },
    react: { useSuspense: true },
  })

export default i18n
