import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/env', () => ({ API_URL: 'http://api.test/api/v1', USE_MOCK: false }))

const { http, setAuthHandlers, REQUEST_TIMEOUT_MS } = await import('./http')
const { httpApi, DEFAULT_SETTINGS, invalidateCatalog } = await import('./client')
const { ApiError } = await import('./types')

type Reply = [status: number, body?: unknown] | 'network'
type Handler = (config: InternalAxiosRequestConfig) => Reply | Promise<Reply>

/** Replaces the network: every request goes to `handler`. */
function serve(handler: Handler) {
  const calls: InternalAxiosRequestConfig[] = []
  http.defaults.adapter = async (config) => {
    // A snapshot: a retried request reuses (and mutates) the same config object.
    calls.push({ ...config, headers: config.headers.toJSON() } as never)
    const reply = await handler(config)
    if (reply === 'network') {
      throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, {})
    }
    const [status, data] = reply
    const response: AxiosResponse = {
      data,
      status,
      statusText: String(status),
      headers: {},
      config,
      request: {},
    }
    if (status >= 400) {
      throw new AxiosError(`HTTP ${status}`, AxiosError.ERR_BAD_RESPONSE, config, {}, response)
    }
    return response
  }
  return calls
}

const product = (id: string, slug: string, categoryId: string, priceAfter: number) => ({
  id,
  slug,
  title: { fr: slug, en: slug, ar: slug },
  description: { fr: '', en: '', ar: '' },
  categoryId,
  images: [],
  priceBefore: priceAfter,
  priceAfter,
  discountPercent: 0,
  stock: 5,
  variants: [],
  isActive: true,
  isFeatured: false,
  soldCount: 0,
  ratingAvg: 0,
  ratingCount: 0,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
})

const order = {
  items: [{ productId: 'p1', qty: 1, variant: null }],
  customer: {
    fullName: 'Amina Tazi',
    phone: '0612345678',
    city: 'Rabat',
    address: '12 Rue Atlas, Agdal',
    notes: '',
  },
  lang: 'fr' as const,
  attribution: null,
}

let unregister: () => void = () => {}
const onUnauthorized = vi.fn()
const getToken = vi.fn(async (force: boolean) => (force ? 'fresh-token' : 'token-123'))

beforeEach(() => {
  invalidateCatalog()
  unregister = setAuthHandlers({ getToken, onUnauthorized })
})
afterEach(() => {
  unregister()
  vi.clearAllMocks()
})

describe('http instance', () => {
  it('uses VITE_API_URL with the /api/v1 prefix and a 15 s timeout', () => {
    expect(http.defaults.baseURL).toBe('http://api.test/api/v1')
    expect(http.defaults.timeout).toBe(15_000)
    expect(REQUEST_TIMEOUT_MS).toBe(15_000)
  })

  it('retries a GET once after a network error', async () => {
    let attempts = 0
    const calls = serve(() => (++attempts === 1 ? 'network' : [200, []]))
    await expect(httpApi.getCategories()).resolves.toEqual([])
    expect(calls).toHaveLength(2)
  })

  it('gives up after one retry', async () => {
    const calls = serve(() => 'network')
    await expect(httpApi.getProduct('x')).rejects.toMatchObject({ reason: 'network' })
    expect(calls).toHaveLength(2)
  })

  it('never retries a POST', async () => {
    const calls = serve(() => 'network')
    await expect(httpApi.placeOrder(order)).rejects.toMatchObject({
      code: 'unavailable',
      reason: 'network',
    })
    expect(calls).toHaveLength(1)
  })

  it('sends the Bearer token on admin routes only', async () => {
    const calls = serve(() => [200, product('p1', 'a', 'c1', 10)])
    await httpApi.admin.product('p1')
    await httpApi.getProduct('a')
    expect(calls[0]!.headers.Authorization).toBe('Bearer token-123')
    expect(calls[1]!.headers.Authorization).toBeUndefined()
  })

  it('retries a 401 once with a refreshed token, then signs the admin out', async () => {
    const calls = serve(() => [401, { error: { code: 'unauthorized', message: 'Expired' } }])
    await expect(httpApi.admin.product('p1')).rejects.toMatchObject({ code: 'unauthorized' })
    expect(calls.map((c) => c.headers.Authorization)).toEqual([
      'Bearer token-123',
      'Bearer fresh-token',
    ])
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('does not sign out on 403 (signed in, not an admin)', async () => {
    serve(() => [403, { error: { code: 'forbidden', message: 'Admin access required.' } }])
    await expect(httpApi.admin.product('p1')).rejects.toMatchObject({
      code: 'unauthorized',
      reason: 'forbidden',
    })
    expect(onUnauthorized).not.toHaveBeenCalled()
  })
})

describe('error normalization', () => {
  it.each([
    [409, 'out_of_stock', undefined, 'out_of_stock'],
    [409, 'duplicate_order', undefined, 'duplicate_order'],
    [409, 'product_unavailable', undefined, 'product_unavailable'],
    [429, 'too_many_requests', undefined, 'too_many_requests'],
    [503, 'service_unavailable', undefined, 'server_unavailable'],
    [500, 'internal_server_error', undefined, 'server_unavailable'],
    [422, 'validation_error', [{ field: 'body.customer.phone', message: 'bad' }], 'invalid_phone'],
    [422, 'validation_error', [{ field: 'body.customer.address', message: 'short' }], 'validation'],
  ])('%i %s becomes reason %s', async (status, code, details, reason) => {
    serve(() => [status, { error: { code, message: 'internal detail', details } }])
    const error = await httpApi.placeOrder(order).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ reason, status })
  })

  it('treats a route the backend does not have as not supported', async () => {
    serve(() => [404, { error: { code: 'not_found', message: 'Not Found' } }])
    await expect(httpApi.getProduct('x')).rejects.toMatchObject({
      code: 'unavailable',
      reason: 'not_supported',
    })
  })

  it('keeps a real missing product as not_found', async () => {
    serve(() => [404, { error: { code: 'not_found', message: 'Product not found.' } }])
    await expect(httpApi.getProduct('nope')).rejects.toMatchObject({ code: 'not_found' })
  })

  it('reports a timeout', async () => {
    http.defaults.adapter = async (config) => {
      throw new AxiosError('timeout', AxiosError.ECONNABORTED, config, {})
    }
    await expect(httpApi.placeOrder(order)).rejects.toMatchObject({ reason: 'timeout' })
  })
})

describe('backend shapes', () => {
  it('walks product pages and applies shop filters in the browser', async () => {
    const calls = serve((config) => {
      if (config.url === '/categories')
        return [200, [{ id: 'c1', slug: 'fashion', name: {}, image: '', order: 1 }]]
      if (config.params?.cursor === 'next')
        return [200, { items: [product('p2', 'b', 'c2', 50)], nextCursor: null }]
      return [200, { items: [product('p1', 'a', 'c1', 100)], nextCursor: 'next' }]
    })
    const page = await httpApi.getProducts({ category: 'fashion' })
    expect(page.items.map((p) => p.id)).toEqual(['p1'])
    expect(page.priceRange).toEqual([100, 100])
    expect(calls.some((c) => c.params?.limit === 100)).toBe(true)
  })

  it('posts an order with the honeypot and only the session ID it was given', async () => {
    const calls = serve(() => [201, { publicCode: 'NN-2026-000001', total: 135 }])
    await expect(httpApi.placeOrder({ ...order, sessionId: 'abcdef0123456789' })).resolves.toEqual({
      publicCode: 'NN-2026-000001',
      total: 135,
    })
    const body = JSON.parse(calls[0]!.data as string)
    expect(calls[0]!.url).toBe('/orders')
    expect(body).toMatchObject({ sessionId: 'abcdef0123456789', website: '' })
    expect(body).not.toHaveProperty('attribution.total')
  })

  it('maps the reviews page to approved reviews of the product', async () => {
    serve(() => [
      200,
      {
        items: [{ id: 'r1', authorName: 'Sara', rating: 5, comment: 'Top', createdAt: 'x' }],
        nextCursor: null,
        summary: { average: 5, count: 1, distribution: {} },
      },
    ])
    expect(await httpApi.getReviews('p1')).toEqual([
      {
        id: 'r1',
        authorName: 'Sara',
        rating: 5,
        comment: 'Top',
        createdAt: 'x',
        productId: 'p1',
        status: 'approved',
        photos: [],
        verifiedBuyer: false,
      },
    ])
  })

  it('submits a review to the product route without phone or photos', async () => {
    const calls = serve(() => [201, { status: 'pending', messageKey: 'reviews.submitted.pending' }])
    await httpApi.submitReview({
      productId: 'p1',
      authorName: 'Sara',
      rating: 4,
      comment: 'Bien',
      phone: '0612345678',
      photos: ['x'],
    })
    expect(calls[0]!.url).toBe('/products/p1/reviews')
    expect(JSON.parse(calls[0]!.data as string)).toEqual({
      authorName: 'Sara',
      rating: 4,
      comment: 'Bien',
      website: '',
    })
  })

  it('falls back to default settings until the store is configured', async () => {
    serve(() => [503, { error: { code: 'service_unavailable', message: 'Not configured' } }])
    expect(await httpApi.getSettings()).toEqual(DEFAULT_SETTINGS)
    serve(() => [404, { error: { code: 'not_found', message: 'Settings not found.' } }])
    expect(await httpApi.admin.settings()).toEqual(DEFAULT_SETTINGS)
  })

  it('polls the new-orders summary with since', async () => {
    const calls = serve(() => [200, { count: 0, latest: [], serverTime: 'now' }])
    await httpApi.admin.newOrders('2026-12-21T10:00:00Z')
    expect(calls[0]!.url).toBe('/admin/orders/summary')
    expect(calls[0]!.params).toEqual({ since: '2026-12-21T10:00:00Z' })
  })

  it('refuses a wrong image type before asking for a signature', async () => {
    const calls = serve(() => [200, {}])
    const file = new File(['x'], 'doc.pdf', { type: 'application/pdf' })
    await expect(httpApi.admin.uploadImage(file)).rejects.toMatchObject({ message: 'file_type' })
    // Not made smaller here (jsdom cannot decode pictures), so 5 MB is still the most sent.
    for (const megabytes of [5, 25]) {
      const big = new File([new Uint8Array(megabytes * 1024 * 1024 + 1)], 'big.jpg', {
        type: 'image/jpeg',
      })
      await expect(httpApi.admin.uploadImage(big)).rejects.toMatchObject({
        message: 'file_too_large',
      })
    }
    expect(calls).toHaveLength(0)
  })
})

describe('routes added for the admin and tracking', () => {
  it('tracks an order with the code and phone in the body, never in the URL', async () => {
    const calls = serve(() => [200, { publicCode: 'NN-2026-000001', status: 'new', items: [] }])
    await httpApi.trackOrder(' NN-2026-000001 ', '0612345678')
    expect(calls[0]!.url).toBe('/orders/track')
    expect(JSON.parse(calls[0]!.data as string)).toEqual({
      code: 'NN-2026-000001',
      phone: '0612345678',
    })
    expect(calls[0]!.headers.Authorization).toBeUndefined()
  })

  it('logs a call on the order', async () => {
    const calls = serve(() => [200, {}])
    await httpApi.admin.logCall('o1', { outcome: 'confirmed', note: ' ok ' })
    expect([calls[0]!.method, calls[0]!.url]).toEqual(['post', '/admin/orders/o1/calls'])
    expect(JSON.parse(calls[0]!.data as string)).toEqual({
      outcome: 'confirmed',
      nextCallAt: null,
      note: 'ok',
    })
  })

  it('reports a number that is already on the blacklist', async () => {
    serve(() => [409, { error: { code: 'already_blacklisted', message: 'x', details: null } }])
    await expect(
      httpApi.admin.addToBlacklist({ phone: '0612345678', reason: '' }),
    ).rejects.toMatchObject({ message: 'already_blacklisted', reason: 'conflict' })
  })

  it('sends the ad source only when there is one', async () => {
    const calls = serve(() => [201, { publicCode: 'NN-2026-000001', total: 10 }])
    const attribution = {
      source: 'facebook',
      medium: null,
      campaign: null,
      content: null,
      landingPath: '/',
    }
    await httpApi.placeOrder(order)
    await httpApi.placeOrder({ ...order, attribution })
    expect(JSON.parse(calls[0]!.data as string)).not.toHaveProperty('attribution')
    expect(JSON.parse(calls[1]!.data as string)).toMatchObject({ attribution })
  })

  it('reads the dashboard for a range with the admin token', async () => {
    const calls = serve(() => [200, { recommendations: [] }])
    await httpApi.admin.dashboard('30d')
    expect(calls[0]).toMatchObject({ url: '/admin/dashboard', params: { range: '30d' } })
    expect(calls[0]!.headers.Authorization).toBe('Bearer token-123')
  })
})
