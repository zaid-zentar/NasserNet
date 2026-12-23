/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string
  readonly VITE_FIREBASE_API_KEY: string
  readonly VITE_FIREBASE_AUTH_DOMAIN: string
  readonly VITE_FIREBASE_PROJECT_ID: string
  readonly VITE_FIREBASE_APP_ID: string
  readonly VITE_SITE_URL: string
  /** Fallback WhatsApp number while `GET /settings/public` is not available, e.g. +212600000000. */
  readonly VITE_WHATSAPP_NUMBER?: string
  /** 'true' runs the dev server on the in-browser mock data layer. Ignored by builds. */
  readonly VITE_USE_MOCK?: string
  /**
   * Dev server only: `127.0.0.1:9099` points admin sign-in at the Firebase Auth
   * emulator (used by the e2e tests). Builds ignore it.
   */
  readonly VITE_FIREBASE_AUTH_EMULATOR_HOST?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
