import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/env', () => ({ API_URL: 'http://api.test', USE_MOCK: false }))
vi.mock('@/lib/auth', () => ({
  idToken: vi.fn(async () => 'token-123'),
  signIn: vi.fn(),
  signOut: vi.fn(),
  currentAdmin: vi.fn(),
}))

const { httpApi, DEFAULT_SETTINGS } = await import('./client')
const { ApiError } = await import('./types')

function reply(status: number, body: unknown) {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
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
  views: 0,
  clicks: 0,
  soldCount: 0,
  ratingAvg: 0,
  ratingCount: 0,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
})

afterEach(() => vi.unstubAllGlobals())

describe('http client', () => {
  it('walks product pages and applies shop filters in the browser', async () => {
    const fetch = vi.fn(async (url: URL) => {
      if (url.pathname === '/categories')
        return reply(200, [{ id: 'c1', slug: 'fashion', name: {}, image: '', order: 1 }])
      if (url.searchParams.get('cursor') === 'next')
        return reply(200, { items: [product('p2', 'b', 'c2', 50)], nextCursor: null })
      return reply(200, { items: [product('p1', 'a', 'c1', 100)], nextCursor: 'next' })
    })
    vi.stubGlobal('fetch', fetch)
    const page = await httpApi.getProducts({ category: 'fashion' })
    expect(page.items.map((p) => p.id)).toEqual(['p1'])
    expect(page.priceRange).toEqual([100, 100])
    expect(fetch.mock.calls.some(([u]) => (u as URL).searchParams.get('limit') === '100')).toBe(
      true,
    )
  })

  it('sends the admin token and maps backend errors', async () => {
    const fetch = vi.fn<(url: URL, init?: RequestInit) => Promise<Response>>(async () =>
      reply(403, { error: { code: 'forbidden', message: 'Admin only' } }),
    )
    vi.stubGlobal('fetch', fetch)
    await expect(httpApi.admin.product('p1')).rejects.toMatchObject({ code: 'unauthorized' })
    const init = fetch.mock.calls[0]![1] as RequestInit
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token-123')
  })

  it('treats a route the backend does not have yet as unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => reply(404, { error: { code: 'not_found', message: 'Not Found' } })),
    )
    await expect(httpApi.placeOrder({} as never)).rejects.toBeInstanceOf(ApiError)
    await expect(httpApi.placeOrder({} as never)).rejects.toMatchObject({ code: 'unavailable' })
    expect(await httpApi.getSettings()).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps a real missing product as not_found', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        reply(404, { error: { code: 'not_found', message: 'Product not found.' } }),
      ),
    )
    await expect(httpApi.getProduct('nope')).rejects.toMatchObject({ code: 'not_found' })
  })
})
