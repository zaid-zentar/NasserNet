import type { Language, LocalizedText } from '@/lib/types'

const LOCALES: Record<Language, string> = { ar: 'ar-MA', fr: 'fr-MA', en: 'en-GB' }

/** Picks the text for the active language, falling back to French then any value. */
export function pick(text: LocalizedText | undefined, lang: Language): string {
  if (!text) return ''
  return text[lang] || text.fr || text.en || text.ar
}

/**
 * Formats an integer MAD amount. Western digits are used in every language,
 * which is what Moroccan shops print on price tags.
 */
export function formatPrice(amount: number, lang: Language): string {
  const n = new Intl.NumberFormat(`${LOCALES[lang]}-u-nu-latn`, {
    maximumFractionDigits: 0,
  }).format(amount)
  return lang === 'ar' ? `${n} درهم` : `${n} MAD`
}

export function formatNumber(value: number, lang: Language): string {
  return new Intl.NumberFormat(`${LOCALES[lang]}-u-nu-latn`).format(value)
}

export function formatDate(iso: string, lang: Language, withTime = false): string {
  return new Intl.DateTimeFormat(`${LOCALES[lang]}-u-nu-latn`, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(new Date(iso))
}

/** Normalises a Moroccan mobile number to 06XXXXXXXX / 07XXXXXXXX, or null. */
export function normalizeMoroccanPhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, '')
  const m = /^(?:\+212|00212|0)([567]\d{8})$/.exec(digits)
  return m ? `0${m[1]}` : null
}
