/**
 * The whole store on this computer, to try by hand: `npm run demo`.
 *
 *   http://127.0.0.1:5173   storefront, and the admin at /admin
 *   http://127.0.0.1:8000   the real API
 *
 * Sample products live in memory and vanish when you stop it (Ctrl+C). Sign-in uses
 * the Firebase Auth emulator, with the accounts in scripts/emulator_users.json. No real
 * project is contacted: Telegram is off and image uploads need real Cloudinary keys.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))
const windows = process.platform === 'win32'
const venv = windows ? '.venv\\Scripts\\python.exe' : '.venv/bin/python'
const python = existsSync(`${root}/backend/${venv}`) ? venv : 'python'
const AUTH = '127.0.0.1:9099'
const SITE = 'http://127.0.0.1:5173'

const start = (command, cwd, env = {}) =>
  spawn(command, { cwd, shell: true, stdio: 'inherit', env: { ...process.env, ...env } }).on(
    'exit',
    (code) => process.exit(code ?? 1),
  )

async function answers(url, seconds) {
  for (let i = 0; i < seconds; i++) {
    if (
      await fetch(url).then(
        () => true,
        () => false,
      )
    )
      return
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error(`${url} did not start`)
}

start('npx --yes firebase-tools@16.0.1 emulators:start --project demo-nassernet --only auth', root)
await answers(`http://${AUTH}/`, 180)
start(`${python} -m tests.e2e_server`, `${root}/backend`, { E2E_PORT: '8000', E2E_ORIGIN: SITE })
await answers('http://127.0.0.1:8000/health', 60)
start('npx vite --host 127.0.0.1 --port 5173 --strictPort', `${root}/frontend`, {
  VITE_USE_MOCK: 'false',
  VITE_SITE_URL: SITE,
  VITE_API_URL: 'http://127.0.0.1:8000/api/v1',
  VITE_FIREBASE_API_KEY: 'demo',
  VITE_FIREBASE_AUTH_DOMAIN: 'localhost',
  VITE_FIREBASE_PROJECT_ID: 'demo-nassernet',
  VITE_FIREBASE_APP_ID: 'demo',
  VITE_FIREBASE_AUTH_EMULATOR_HOST: AUTH,
})
