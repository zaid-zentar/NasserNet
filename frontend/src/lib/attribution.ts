/**
 * Ad attribution: remembers the utm_* parameters of the visit that brought the
 * customer, so the order can be grouped by advertising source in the admin.
 * Last click wins and expires after 30 days. Stored on this device only.
 */
import type { Attribution } from '@/lib/types'

const KEY = 'nn-attribution-v1'
const TTL = 30 * 86_400_000

interface Stored extends Attribution {
  at: number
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
  const value: Stored = {
    source: source.toLowerCase().slice(0, 60),
    medium: p.get('utm_medium')?.slice(0, 60) ?? null,
    campaign: p.get('utm_campaign')?.slice(0, 120) ?? null,
    content: p.get('utm_content')?.slice(0, 120) ?? null,
    landingPath: url.pathname,
    at: Date.now(),
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(value))
  } catch {
    /* storage disabled: the order simply has no attribution */
  }
}

export function getAttribution(): Attribution | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const { at, ...rest } = JSON.parse(raw) as Stored
    if (Date.now() - at > TTL) {
      localStorage.removeItem(KEY)
      return null
    }
    return rest
  } catch {
    return null
  }
}
