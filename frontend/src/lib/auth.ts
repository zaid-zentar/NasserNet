/**
 * Admin sign-in with Firebase Authentication.
 *
 * The backend's `require_admin` dependency accepts a Firebase ID token with the
 * custom claim `admin: true`, sent as `Authorization: Bearer <token>`. Firebase
 * is imported on first use, so storefront visitors never download it.
 */
import type { Auth, User } from 'firebase/auth'

import { ApiError } from '@/lib/api/types'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

let pending: Promise<{ auth: Auth; mod: typeof import('firebase/auth') }> | null = null

function load() {
  if (!config.apiKey || config.apiKey.startsWith('your-')) {
    return Promise.reject(new ApiError('unavailable', 'firebase_not_configured'))
  }
  pending ??= Promise.all([import('firebase/app'), import('firebase/auth')]).then(([app, mod]) => {
    const firebase = app.getApps()[0] ?? app.initializeApp(config)
    return { auth: mod.getAuth(firebase), mod }
  })
  return pending
}

async function isAdmin(user: User): Promise<boolean> {
  const result = await user.getIdTokenResult()
  return result.claims.admin === true
}

export async function signIn(email: string, password: string): Promise<{ email: string }> {
  const { auth, mod } = await load()
  let user: User
  try {
    user = (await mod.signInWithEmailAndPassword(auth, email, password)).user
  } catch {
    throw new ApiError('unauthorized')
  }
  if (!(await isAdmin(user))) {
    await mod.signOut(auth)
    throw new ApiError('unauthorized', 'not_admin')
  }
  return { email: user.email ?? email }
}

export async function signOut(): Promise<void> {
  const { auth, mod } = await load()
  await mod.signOut(auth)
}

export async function currentAdmin(): Promise<{ email: string } | null> {
  try {
    const { auth } = await load()
    await auth.authStateReady()
    const user = auth.currentUser
    if (!user || !(await isAdmin(user))) return null
    return { email: user.email ?? '' }
  } catch {
    return null
  }
}

/** A fresh ID token for the signed-in admin, or an `unauthorized` error. */
export async function idToken(): Promise<string> {
  const { auth } = await load()
  await auth.authStateReady()
  if (!auth.currentUser) throw new ApiError('unauthorized')
  return auth.currentUser.getIdToken()
}
