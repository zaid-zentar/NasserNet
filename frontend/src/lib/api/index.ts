import { USE_MOCK } from '@/lib/env'

import { ApiError, type Api } from './types'

export * from './types'

/**
 * Placeholder for the HTTP client. The backend integration is not wired yet,
 * so every call fails with `unavailable` and the UI shows its error states.
 * Run with VITE_USE_MOCK=true to use the in-browser mock data layer.
 */
function unavailable(): Api {
  const fail = () => Promise.reject(new ApiError('unavailable'))
  const handler: ProxyHandler<object> = {
    get: (_t, key) => (key === 'admin' ? new Proxy({}, handler) : fail),
  }
  return new Proxy({}, handler) as Api
}

/**
 * The mock layer is loaded on first use, so its seed data stays out of the
 * entry bundle. Every method is async, so callers do not notice.
 */
function lazyMock(): Api {
  // Start fetching the chunk right away, in parallel with the first render.
  const pending = import('@/mocks/mockApi').then((m) => m.mockApi)
  const load = () => pending
  const wrap = (pick: (api: Api) => Record<string, unknown>): ProxyHandler<object> => ({
    get: (_t, key: string) =>
      key === 'admin'
        ? new Proxy(
            {},
            wrap((a) => a.admin as unknown as Record<string, unknown>),
          )
        : (...args: unknown[]) =>
            load().then((a) => (pick(a)[key] as (...x: unknown[]) => unknown)(...args)),
  })
  return new Proxy(
    {},
    wrap((a) => a as unknown as Record<string, unknown>),
  ) as Api
}

export const api: Api = USE_MOCK ? lazyMock() : unavailable()
