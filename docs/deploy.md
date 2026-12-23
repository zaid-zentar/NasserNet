# Deploying NasserNet

Nothing here has been run: no service is deployed and no Firebase rule or index is
published. Follow the steps in order. Commands are PowerShell, from the repository root.

> **Free hosting for the client's store:** follow [client-handover.md](client-handover.md)
> instead. Vercel's free plan does not allow commercial use, so the Vercel steps below need
> its paid plan.

| Part | Files | Target |
| --- | --- | --- |
| API | `backend/vercel.json`, `backend/api/index.py`, or `backend/Dockerfile` | Vercel, or Docker on Render |
| Storefront and admin | `frontend/vercel.json` | Vercel |
| Database | `firestore.rules`, `firestore.indexes.json`, `firebase.json` | Firebase |

The API variables are explained in [backend-deploy.md](backend-deploy.md) and the Firebase
console steps in [firebase-setup.md](firebase-setup.md).

## 1. Test locally first

Java 25 runs the Firestore emulator, the only way to test real transactions and rules
without a real database:

```powershell
winget install --id EclipseAdoptium.Temurin.25.JRE -e
```

In a **new** terminal, `java -version` must print 25 or newer. Then:

```powershell
npm --prefix frontend run test:emulator
npm --prefix frontend run test:e2e:firestore
```

Without Java, `npm --prefix frontend run test:e2e` runs the same browser tests on an
in-memory store, and `npm --prefix frontend run demo` opens it for you to try. None of these commands can reach a real project: they use the offline
project `demo-nassernet`.

## 2. Firestore

Production should have its own Firebase project, separate from the one used for tests.

```powershell
npx firebase-tools@16.0.1 login
npx firebase-tools@16.0.1 deploy --only firestore --project YOUR_PROJECT_ID
```

- The rules refuse every direct browser access. The API uses the Admin SDK, which is not
  subject to them, so publishing them breaks nothing in this version.
- Indexes take a few minutes to build. Until then, filtered product and order lists
  answer an error.
- Turn on the three TTL policies in [data-model.md](data-model.md#retention-ttl-policies).
- Turn on point-in-time recovery or scheduled backups in the Firestore console.
- TTL, recovery and backups need the Blaze plan and have no free allowance. Without them the
  store works, but old visit records stay and lost data cannot be restored.

Create the settings and categories (existing documents are never changed). The script
uses the project in `backend/.env` and asks you to repeat its ID:

```powershell
backend\.venv\Scripts\python.exe scripts\seed.py --project YOUR_PROJECT_ID
```

`--demo-products` adds 24 sample products and is refused once the project has orders.
Their pictures are files of the storefront (`local:...`): replace them when you edit them.

Create the admin user in the Firebase console (Authentication → Users), then:

```powershell
backend\.venv\Scripts\python.exe scripts\set_admin_claim.py YOUR_ADMIN_EMAIL
```

Turn public sign-up off: Authentication → Settings → User actions → untick "Enable create".
An account without the claim sees no data, so this only keeps strangers from piling up.

## 3. API

Follow [backend-deploy.md](backend-deploy.md) with **Root Directory** `backend`. The values
that matter most:

- `ENV=production`
- `ALLOWED_ORIGINS`: the exact storefront address, without a final slash
- `TRUST_PROXY_HEADERS=true` on Vercel and Render, or every visitor shares one rate limit
- `RATE_LIMIT_STORAGE_URI`: a Redis address if several instances run (always the case on
  Vercel). With `memory://`, each instance counts separately, so the limits are looser.
- `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`: optional; empty means no notification

`https://YOUR_API/health` must answer `ok` and `https://YOUR_API/ready` must answer `ready`.

## 4. Storefront and admin

A second Vercel project with **Root Directory** `frontend`. The build reads:

| Variable | Value |
| --- | --- |
| `VITE_SITE_URL` | The storefront address |
| `VITE_API_URL` | `https://YOUR_API/api/v1` |
| `VITE_WHATSAPP_NUMBER` | The store's number, `+212...` |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | From Firebase → Project settings → Your apps. Public values, not secrets. |

These are baked in at build time: change one, then redeploy. `VITE_API_URL` is also written
into the Content-Security-Policy, so a wrong value blocks every call to the API.

Leave `VITE_USE_MOCK` and `VITE_FIREBASE_AUTH_EMULATOR_HOST` unset. Production builds
ignore both.

In Google Cloud → Credentials, restrict the Firebase web API key to your storefront address
and to the Identity Toolkit and Token Service APIs.

## 5. Check the live store

1. Open the storefront in Arabic, French and English.
2. Place one order with your own phone, find it in the admin, then cancel it. The stock
   must come back.
3. Upload a product picture.
4. `https://YOUR_API/docs` must answer 404, and `https://YOUR_API/api/v1/admin/orders` 401.
5. In the browser console, no line may mention Content-Security-Policy.

## Going back

Vercel keeps earlier deployments: Deployments → the last good one → Promote. The database
format only gained optional fields, so the previous version can still read it. The exceptions
are an order marked `returned` and the seller identity in the settings, which a version
older than them cannot read.
