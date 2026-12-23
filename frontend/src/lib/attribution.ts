/**
 * Ad attribution: remembers the utm_* parameters of the visit that brought the
 * customer, so the order can be grouped by advertising source in the admin.
 * Last click wins and expires after 30 days.
 *
 * Kept in memory for the visit; written to this device, and sent with an order,
 * only after the visitor accepted analytics cookies.
 */
import { hasAnalyticsConsent, onConsentChange } from '@/lib/consent'
import type { Attribution } from '@/lib/types'

const KEY = 'nn-attribution-v1'
const TTL = 30 * 86_400_000

interface Stored extends Attribution {
  at: number
}

let visit: Stored | null = null

function persist(): void {
  if (!visit || !hasAnalyticsConsent()) return
  try {
    localStorage.setItem(KEY, JSON.stringify(visit))
  } catch {
    /* storage disabled: kept in memory only */
  }
}

/** Click IDs set by ad platforms when a link has no utm_source. */
const CLICK_IDS: [string, string][] = [
  ['fbclid', 'facebook'],
  ['ttclid', 'tiktok'],
  ['gclid', 'google'],
]

export function captureAttribution(url: URL = new URL(window.location.href)): void {
  const p = url.searchParams
  let source = p.get('utm_source')
  if (!source) source = CLICK_IDS.find(([k]) => p.has(k))?.[1] ?? null
  if (!source) return
  visit = {
    source: source.toLowerCase().slice(0, 60),
    medium: p.get('utm_medium')?.slice(0, 60) ?? null,
    campaign: p.get('utm_campaign')?.slice(0, 120) ?? null,
    content: p.get('utm_content')?.slice(0, 120) ?? null,
    landingPath: url.pathname,
    at: Date.now(),
  }
  persist()
}

export function getAttribution(): Attribution | null {
  try {
    const raw = localStorage.getItem(KEY)
    const stored = visit ?? (raw ? (JSON.parse(raw) as Stored) : null)
    if (!stored) return null
    const { at, ...rest } = stored
    if (Date.now() - at > TTL) {
      visit = null
      localStorage.removeItem(KEY)
      return null
    }
    return rest
  } catch {
    return null
  }
}

/** For `POST /orders`: the ad source with analytics consent, else null. */
export function orderAttribution(): Attribution | null {
  return hasAnalyticsConsent() ? getAttribution() : null
}

if (typeof window !== 'undefined') {
  onConsentChange((consent) => {
    if (consent?.analytics) return persist()
    try {
      localStorage.removeItem(KEY)
    } catch {
      /* nothing stored */
    }
  })
}
