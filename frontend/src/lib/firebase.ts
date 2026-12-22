/**
 * Firebase, for admin sign-in only (email and password).
 *
 * Loaded on first use from the admin pages, so storefront visitors never
 * download it. The browser uses Firebase Authentication and nothing else: it
 * never reads Firestore. Orders and every other document go through the API.
 */
import type { Auth } from 'firebase/auth'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

/** Dev server and the `--mode e2e` test build only: never in a production build. */
const EMULATOR_HOST =
  import.meta.env.DEV || import.meta.env.MODE === 'e2e'
    ? import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST
    : undefined

export const firebaseConfigured = Boolean(config.apiKey && !config.apiKey.startsWith('your-'))

export interface FirebaseAuth {
  auth: Auth
  mod: typeof import('firebase/auth')
}

let pending: Promise<FirebaseAuth> | null = null

/** The Firebase Auth instance, initialized once. Rejects when not configured. */
export function loadFirebaseAuth(): Promise<FirebaseAuth> {
  if (!firebaseConfigured) return Promise.reject(new Error('firebase_not_configured'))
  pending ??= Promise.all([import('firebase/app'), import('firebase/auth')]).then(([app, mod]) => {
    const firebase = app.getApps()[0] ?? app.initializeApp(config)
    // Email and password only: without the popup resolver that getAuth() adds,
    // no Google script or iframe is ever loaded (and the CSP needs no exception).
    const auth = mod.initializeAuth(firebase, {
      persistence: [
        mod.indexedDBLocalPersistence,
        mod.browserLocalPersistence,
        mod.browserSessionPersistence,
      ],
    })
    if (EMULATOR_HOST) {
      mod.connectAuthEmulator(auth, `http://${EMULATOR_HOST}`, { disableWarnings: true })
    }
    return { auth, mod }
  })
  return pending
}
