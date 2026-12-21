/**
 * The visitor's cookie choices, kept in localStorage (`nn-consent-v1`).
 *
 * - essential: cart, language, security. Always on, no choice.
 * - functional: remember things between visits, such as the anonymous
 *   analytics session ID. Off until accepted.
 * - analytics: anonymous product views and clicks sent to POST /events.
 *   Off until accepted.
 */
const KEY = 'nn-consent-v1'

export interface Consent {
  analytics: boolean
  functional: boolean
  at: string
}

const listeners = new Set<(c: Consent | null) => void>()

export function readConsent(): Consent | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<Consent>
    return {
      analytics: value.analytics === true,
      // Choices saved before the functional category existed: not accepted.
      functional: value.functional === true,
      at: String(value.at ?? ''),
    }
  } catch {
    return null
  }
}

export function saveConsent(choice: { analytics: boolean; functional: boolean }): void {
  const value: Consent = { ...choice, at: new Date().toISOString() }
  try {
    localStorage.setItem(KEY, JSON.stringify(value))
  } catch {
    /* storage disabled: the choice holds for this page only */
  }
  listeners.forEach((l) => l(value))
}

/** Called with the new choice whenever it changes. */
export function onConsentChange(listener: (c: Consent | null) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const hasAnalyticsConsent = () => readConsent()?.analytics === true
export const hasFunctionalConsent = () => readConsent()?.functional === true
