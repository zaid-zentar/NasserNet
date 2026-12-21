import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import { setAuthHandlers } from '@/lib/api/http'
import { firebaseAuth, type AuthAdapter, type AuthState } from '@/lib/auth'
import { USE_MOCK } from '@/lib/env'

import { AuthContext, SESSION_EXPIRED_KEY } from './context'

/** The mock adapter is loaded only in mock mode, so builds never include it. */
function lazyMockAuth(): AuthAdapter {
  const pending = import('@/mocks/mockAuth').then((m) => m.mockAuth)
  return {
    subscribe(listener) {
      let off: (() => void) | null = null
      let stopped = false
      void pending.then((a) => {
        if (!stopped) off = a.subscribe(listener)
      })
      return () => {
        stopped = true
        off?.()
      }
    },
    signIn: (email, password) => pending.then((a) => a.signIn(email, password)),
    signOut: () => pending.then((a) => a.signOut()),
    getToken: (force) => pending.then((a) => a.getToken(force)),
  }
}

/**
 * Admin session for everything under /admin. Registers the ID-token provider
 * used by the axios interceptor, and signs the admin out when the API answers
 * 401 even with a refreshed token; ProtectedRoute then redirects to the login.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const adapter = useMemo(() => (USE_MOCK ? lazyMockAuth() : firebaseAuth), [])
  const [state, setState] = useState<AuthState>({ status: 'loading' })

  useEffect(() => adapter.subscribe(setState), [adapter])

  const signOut = useCallback(async () => {
    await adapter.signOut()
    qc.removeQueries({ queryKey: ['admin'] })
  }, [adapter, qc])

  useEffect(
    () =>
      setAuthHandlers({
        getToken: (force) => adapter.getToken(force),
        onUnauthorized: () => {
          try {
            sessionStorage.setItem(SESSION_EXPIRED_KEY, '1')
          } catch {
            /* storage disabled: the login page just shows no notice */
          }
          void signOut()
        },
      }),
    [adapter, signOut],
  )

  const value = useMemo(
    () => ({
      state,
      signIn: (email: string, password: string) => adapter.signIn(email, password),
      signOut,
    }),
    [state, adapter, signOut],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
