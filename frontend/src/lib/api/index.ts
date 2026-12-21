import { USE_MOCK } from '@/lib/env'

import { httpApi } from './client'
import type { Api } from './types'

export * from './types'

/**
 * Dev-only mock layer (`npm run dev:mock`), loaded on first use. Production
 * builds never include it: `import.meta.env.DEV` is false there, so the
 * bundler drops this branch and the mock chunk.
 */
function lazyMock(): Api {
  const pending = import('@/mocks/mockApi').then((m) => m.mockApi)
  const wrap = (pick: (api: Api) => Record<string, unknown>): ProxyHandler<object> => ({
    get: (_t, key: string) =>
      key === 'admin'
        ? new Proxy(
            {},
            wrap((a) => a.admin as unknown as Record<string, unknown>),
          )
        : (...args: unknown[]) =>
            pending.then((a) => (pick(a)[key] as (...x: unknown[]) => unknown)(...args)),
  })
  return new Proxy(
    {},
    wrap((a) => a as unknown as Record<string, unknown>),
  ) as Api
}

export const api: Api = import.meta.env.DEV && USE_MOCK ? lazyMock() : httpApi
