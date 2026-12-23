import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests: the real UI and the real API, never a real Firebase project.
 *
 *   npm run test:e2e             in-memory store, Auth emulator (no Java)
 *   npm run test:e2e:firestore   Firestore and Auth emulators (needs Java 25)
 *
 * Every server below uses its own port, so a running `npm run dev` is left alone.
 */
const root = fileURLToPath(new URL('..', import.meta.url))
const FIRESTORE = process.env.E2E_STORE === 'firestore'
const venv = process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python'
const python = existsSync(`${root}/backend/${venv}`) ? `"${root}/backend/${venv}"` : 'python'

const web = {
  VITE_USE_MOCK: 'false',
  VITE_SITE_URL: 'http://127.0.0.1:5181',
  VITE_API_URL: 'http://127.0.0.1:8100/api/v1',
  VITE_FIREBASE_API_KEY: 'e2e',
  VITE_FIREBASE_AUTH_DOMAIN: 'localhost',
  VITE_FIREBASE_PROJECT_ID: 'demo-nassernet',
  VITE_FIREBASE_APP_ID: 'e2e',
  VITE_FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
}

export default defineConfig({
  testDir: './e2e',
  // Every test owns its products and orders. Two workers keep a small PC responsive.
  workers: 2,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    // An optimized build with its Content-Security-Policy, as in production.
    baseURL: 'http://127.0.0.1:5181',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `npx --yes firebase-tools@16.0.1 emulators:start --project demo-nassernet --only ${FIRESTORE ? 'auth,firestore' : 'auth'}`,
      cwd: root,
      url: 'http://127.0.0.1:9099/',
      // `npm run demo` may be open: it uses the same local accounts.
      reuseExistingServer: !FIRESTORE,
      timeout: 180_000,
    },
    {
      command: `${python} -m tests.e2e_server`,
      cwd: `${root}/backend`,
      url: 'http://127.0.0.1:8100/health',
      timeout: 60_000,
      stderr: 'pipe',
    },
    {
      command:
        'npx vite build --mode e2e --logLevel error --outDir node_modules/.e2e-dist --emptyOutDir && npx vite preview --outDir node_modules/.e2e-dist --host 127.0.0.1 --port 5181 --strictPort',
      url: 'http://127.0.0.1:5181/',
      env: web,
      timeout: 120_000,
    },
  ],
})
