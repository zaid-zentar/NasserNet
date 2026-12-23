/**
 * Runs a test suite against the Firestore and Auth emulators (needs Java 25).
 *
 *   npm run test:emulator        backend/tests_emulator: transactions, rules, seed
 *   npm run test:e2e:firestore   the Playwright suite on the Firestore emulator
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../..', import.meta.url))
const run = (command, options = {}) =>
  spawnSync(command, { stdio: 'inherit', shell: true, ...options }).status ?? 1

if (run('java -version', { stdio: 'ignore' }) !== 0) {
  console.error('Java 25 is needed by the Firestore emulator. See docs/deploy.md.')
  process.exit(1)
}

if (process.argv[2] === 'e2e') {
  process.exit(
    run('npx playwright test', {
      cwd: `${root}/frontend`,
      env: { ...process.env, E2E_STORE: 'firestore' },
    }),
  )
}

const windows = process.platform === 'win32'
const venv = windows ? '.venv\\Scripts\\python.exe' : '.venv/bin/python'
const python = existsSync(`${root}/backend/${venv}`) ? venv : 'python'
process.exit(
  run(
    'npx --yes firebase-tools@16.0.1 emulators:exec --project demo-nassernet ' +
      `--only auth,firestore "cd backend && ${python} -m pytest tests_emulator"`,
    { cwd: root },
  ),
)
