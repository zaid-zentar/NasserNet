import { USE_MOCK } from '@/lib/env'
import { mockApi } from '@/mocks/mockApi'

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

export const api: Api = USE_MOCK ? mockApi : unavailable()
