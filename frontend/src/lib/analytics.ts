/**
 * Anonymous storefront analytics, sent to `POST /events` only after the
 * visitor accepted analytics cookies.
 *
 * - Events are queued and sent in batches every 5 seconds, and when the page
 *   is hidden or closed (with `navigator.sendBeacon`, as `text/plain` so no
 *   CORS preflight is needed; the backend parses it as JSON).
 * - An event is its type, a product ID, the language and an anonymous session
 *   ID: never a name, phone, address or anything typed by the visitor.
 * - The session ID is a random value. It is stored (localStorage) only when
 *   functional cookies were accepted; otherwise it lives in memory for this tab.
 *   It changes after 30 minutes without activity.
 */
import i18n from '@/i18n'
import { hasAnalyticsConsent, hasFunctionalConsent, onConsentChange } from '@/lib/consent'
import { API_URL, USE_MOCK } from '@/lib/env'
import type { EventType, Language } from '@/lib/types'

export const FLUSH_MS = 5_000
/** Backend MAX_EVENTS_PER_REQUEST. */
const MAX_BATCH = 20
const MAX_QUEUE = 200
const SESSION_KEY = 'nn-analytics-session'
const SESSION_IDLE_MS = 30 * 60_000

type PublicEventType = Exclude<EventType, 'order_placed'>
interface QueuedEvent {
  type: PublicEventType
  productId?: string
}

const endpoint = () => `${API_URL.replace(/\/+$/, '')}/events`

let queue: QueuedEvent[] = []
let timer: ReturnType<typeof setInterval> | null = null
let memorySession: { id: string; last: number } | null = null

function newId(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function storedSession(): { id: string; last: number } | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as { id: string; last: number }) : null
  } catch {
    return null
  }
}

/** The anonymous session ID, created or renewed as needed. */
function sessionId(): string {
  const now = Date.now()
  const persist = hasFunctionalConsent()
  let current = persist ? (storedSession() ?? memorySession) : memorySession
  if (!current || now - current.last > SESSION_IDLE_MS || !/^[a-f0-9]{32}$/.test(current.id)) {
    current = { id: newId(), last: now }
  }
  current = { ...current, last: now }
  memorySession = current
  if (persist) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(current))
    } catch {
      /* storage full or disabled: memory only */
    }
  }
  return current.id
}

/** For `POST /orders` (`order_placed`): the session ID with consent, else null. */
export function analyticsSessionId(): string | null {
  if (USE_MOCK || !API_URL || !hasAnalyticsConsent()) return null
  return sessionId()
}

function language(): Language {
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'fr').slice(0, 2)
  return lang === 'ar' || lang === 'en' ? lang : 'fr'
}

/** Sends what is queued. `beacon`: the page is going away. */
export function flush(beacon = false): void {
  if (!queue.length) return
  if (!hasAnalyticsConsent()) {
    queue = []
    return
  }
  const sid = sessionId()
  const lang = language()
  while (queue.length) {
    const events = queue.splice(0, MAX_BATCH)
    const body = JSON.stringify({ sessionId: sid, lang, events })
    const blob = new Blob([body], { type: 'text/plain;charset=UTF-8' })
    const sent =
      typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(endpoint(), blob)
    if (!sent) {
      void fetch(endpoint(), {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        keepalive: beacon,
        credentials: 'omit',
      }).catch(() => {
        /* analytics are best effort */
      })
    }
  }
}

function startTimer() {
  if (timer || typeof window === 'undefined') return
  timer = setInterval(() => flush(), FLUSH_MS)
}

/** Records an event; does nothing without analytics consent. */
export function track(type: PublicEventType, productId?: string): void {
  if (USE_MOCK || !API_URL || !hasAnalyticsConsent()) return
  if (type !== 'checkout_start' && !productId) return
  queue.push(productId ? { type, productId } : { type })
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE)
  startTimer()
}

if (typeof window !== 'undefined') {
  // The page may never come back from these: send now, with sendBeacon.
  window.addEventListener('pagehide', () => flush(true))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush(true)
  })
  onConsentChange((consent) => {
    if (!consent?.analytics) queue = []
    if (!consent?.functional) {
      try {
        localStorage.removeItem(SESSION_KEY)
      } catch {
        /* nothing stored */
      }
    }
  })
}
