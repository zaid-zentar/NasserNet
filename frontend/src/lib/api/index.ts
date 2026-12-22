import { USE_MOCK } from '@/lib/env'

import { httpApi } from './client'
import type { Api } from './types'

export * from './types'
export { errorKey, errorMessage } from './errors'

/**
 * `VITE_USE_MOCK=true` switches every call to the in-browser mock layer
 * (`npm run dev:mock`), so design work needs no backend. Components never know
 * which one they talk to. The mock is loaded on first use, and only by the dev
 * server: `USE_MOCK` is false in builds, so the bundler drops the mock chunk.
 */
function lazyMock(): Api {
  const pending = import('@/mocks/mockApi').then((m) => m.mockApi)
  const call =
    (pick: (api: Api) => Record<string, unknown>, key: string) =>
    (...args: unknown[]) =>
      pending.then((a) => (pick(a)[key] as (...x: unknown[]) => unknown)(...args))
  const admin = new Proxy(
    {},
    { get: (_t, key: string) => call((a) => a.admin as unknown as Record<string, unknown>, key) },
  )
  return new Proxy(
    {},
    {
      get: (_t, key: string) => {
        if (key === 'admin') return admin
        // Every mock feature is on; read synchronously, before the chunk loads.
        if (key === 'features') return MOCK_FEATURES
        return call((a) => a as unknown as Record<string, unknown>, key)
      },
    },
  ) as Api
}

const MOCK_FEATURES: Api['features'] = {
  trackOrder: true,
  contactForm: true,
  reviewPhotos: true,
  blacklist: true,
  productExtras: true,
  callLog: true,
}

export const api: Api = USE_MOCK ? lazyMock() : httpApi
