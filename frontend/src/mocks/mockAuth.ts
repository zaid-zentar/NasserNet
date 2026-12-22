/** Dev-only admin sign-in for the mock layer: any email and a 6+ character password. */
import { ApiError } from '@/lib/api/types'
import type { AuthAdapter, AuthState } from '@/lib/auth'

const KEY = 'nn-mock-admin'
const listeners = new Set<(s: AuthState) => void>()

function current(): AuthState {
  const email = sessionStorage.getItem(KEY)
  return email ? { status: 'signedIn', email, isAdmin: true } : { status: 'signedOut' }
}

const emit = () => listeners.forEach((l) => l(current()))

export const mockAuth: AuthAdapter = {
  subscribe(listener) {
    listeners.add(listener)
    listener(current())
    return () => listeners.delete(listener)
  },
  async signIn(email, password) {
    await new Promise((r) => setTimeout(r, 400))
    if (!email.includes('@') || password.length < 6) {
      throw new ApiError('unauthorized', 'bad_credentials')
    }
    sessionStorage.setItem(KEY, email)
    emit()
  },
  async signOut() {
    sessionStorage.removeItem(KEY)
    emit()
  },
  async getToken() {
    return sessionStorage.getItem(KEY) ? 'mock-token' : null
  },
}
