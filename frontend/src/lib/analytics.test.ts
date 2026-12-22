import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/env', () => ({ API_URL: 'http://api.test/api/v1', USE_MOCK: false }))

const { track, flush, analyticsSessionId, FLUSH_MS } = await import('./analytics')
const { saveConsent } = await import('./consent')

const beacon = vi.fn<(url: string, body: Blob) => boolean>(() => true)

async function sentBodies() {
  return Promise.all(beacon.mock.calls.map(async ([, blob]) => JSON.parse(await blob.text())))
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
  Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true })
})
afterEach(() => {
  vi.useRealTimers()
  beacon.mockClear()
})

describe('analytics', () => {
  it('sends nothing before consent', () => {
    track('product_view', 'p1')
    flush(true)
    vi.advanceTimersByTime(FLUSH_MS * 2)
    expect(beacon).not.toHaveBeenCalled()
    expect(analyticsSessionId()).toBeNull()
  })

  it('batches events every 5 seconds after consent, as text/plain without personal data', async () => {
    saveConsent({ analytics: true, functional: false })
    track('product_view', 'p1')
    track('add_to_cart', 'p1')
    track('checkout_start')
    expect(beacon).not.toHaveBeenCalled()
    vi.advanceTimersByTime(FLUSH_MS)
    expect(beacon).toHaveBeenCalledTimes(1)
    const [url, blob] = beacon.mock.calls[0]!
    expect(url).toBe('http://api.test/api/v1/events')
    expect(blob.type).toBe('text/plain;charset=utf-8')
    const [body] = await sentBodies()
    expect(Object.keys(body).sort()).toEqual(['events', 'lang', 'sessionId'])
    expect(body.sessionId).toMatch(/^[a-f0-9]{32}$/)
    expect(body.events).toEqual([
      { type: 'product_view', productId: 'p1' },
      { type: 'add_to_cart', productId: 'p1' },
      { type: 'checkout_start' },
    ])
  })

  it('keeps the session ID in memory unless functional cookies were accepted', () => {
    saveConsent({ analytics: true, functional: false })
    const first = analyticsSessionId()
    expect(first).toMatch(/^[a-f0-9]{32}$/)
    expect(localStorage.getItem('nn-analytics-session')).toBeNull()
    saveConsent({ analytics: true, functional: true })
    expect(analyticsSessionId()).toBe(first)
    expect(localStorage.getItem('nn-analytics-session')).toContain(first!)
    saveConsent({ analytics: true, functional: false })
    expect(localStorage.getItem('nn-analytics-session')).toBeNull()
  })

  it('flushes on page hide and drops the queue when consent is withdrawn', () => {
    saveConsent({ analytics: true, functional: true })
    track('product_click', 'p2')
    window.dispatchEvent(new Event('pagehide'))
    expect(beacon).toHaveBeenCalledTimes(1)
    track('product_click', 'p3')
    saveConsent({ analytics: false, functional: false })
    vi.advanceTimersByTime(FLUSH_MS)
    expect(beacon).toHaveBeenCalledTimes(1)
  })
})
