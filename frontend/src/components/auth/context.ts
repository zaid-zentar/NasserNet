import { createContext, useContext } from 'react'

import type { AuthState } from '@/lib/auth'

export interface AuthContextValue {
  state: AuthState
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

/** sessionStorage flag: the last session ended with a 401 (shown on the login page). */
export const SESSION_EXPIRED_KEY = 'nn-admin-session-expired'

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}
