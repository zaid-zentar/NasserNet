/**
 * Admin authentication, behind one small interface so the mock layer can
 * replace Firebase (`VITE_USE_MOCK=true`).
 *
 * The backend's `require_admin` accepts a Firebase ID token whose custom claim
 * `admin` is true, sent as `Authorization: Bearer <token>`. There is no public
 * sign-up: admin accounts are created in the Firebase console and promoted with
 * `scripts/set_admin_claim.py`.
 */
import { ApiError } from '@/lib/api/types'
import { firebaseConfigured, loadFirebaseAuth } from '@/lib/firebase'

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; email: string; isAdmin: boolean }

export interface AuthAdapter {
  /** Calls `listener` now and on every sign-in, sign-out and token refresh. */
  subscribe(listener: (state: AuthState) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  /** The current ID token (refreshed when `force`), or null when signed out. */
  getToken(force: boolean): Promise<string | null>
}

/** Firebase error codes, mapped to the reasons the login page translates. */
function signInError(e: unknown): ApiError {
  const code = (e as { code?: string } | null)?.code ?? ''
  if (code === 'auth/too-many-requests') {
    return new ApiError('invalid', code, { reason: 'too_many_requests' })
  }
  if (code === 'auth/network-request-failed') {
    return new ApiError('unavailable', code, { reason: 'network' })
  }
  return new ApiError('unauthorized', 'bad_credentials', { reason: 'unauthorized' })
}

export const firebaseAuth: AuthAdapter = {
  subscribe(listener) {
    if (!firebaseConfigured) {
      listener({ status: 'signedOut' })
      return () => {}
    }
    let unsubscribe: (() => void) | null = null
    let stopped = false
    void loadFirebaseAuth()
      .then(({ auth, mod }) => {
        if (stopped) return
        // Fires on sign-in, sign-out and every ID token refresh (about hourly,
        // done by the SDK itself while a listener is registered), so a claim
        // removed in the console is seen at the next refresh.
        unsubscribe = mod.onIdTokenChanged(auth, (user) => {
          if (!user) return listener({ status: 'signedOut' })
          void user
            .getIdTokenResult()
            .then((result) =>
              listener({
                status: 'signedIn',
                email: user.email ?? '',
                isAdmin: result.claims.admin === true,
              }),
            )
            .catch(() => listener({ status: 'signedOut' }))
        })
      })
      .catch(() => listener({ status: 'signedOut' }))
    return () => {
      stopped = true
      unsubscribe?.()
    }
  },
  async signIn(email, password) {
    const { auth, mod } = await loadFirebaseAuth().catch(() => {
      throw new ApiError('unavailable', 'firebase_not_configured', { reason: 'server_unavailable' })
    })
    try {
      await mod.signInWithEmailAndPassword(auth, email.trim(), password)
    } catch (e) {
      throw signInError(e)
    }
  },
  async signOut() {
    if (!firebaseConfigured) return
    const { auth, mod } = await loadFirebaseAuth()
    await mod.signOut(auth)
  },
  async getToken(force) {
    if (!firebaseConfigured) return null
    const { auth } = await loadFirebaseAuth()
    await auth.authStateReady()
    // getIdToken() refreshes an expired token by itself; `force` gets a new one.
    return auth.currentUser ? auth.currentUser.getIdToken(force) : null
  },
}
