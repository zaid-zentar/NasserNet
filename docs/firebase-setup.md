# Firebase, Cloudinary & environment setup checklist

Follow this checklist once for local development, then repeat the environment-variable
steps for production (for example on Vercel). Never commit `backend/.env`,
`frontend/.env`, or the downloaded service-account JSON file.

## 1. Enable Email/Password authentication

- [ ] Open the [Firebase Console](https://console.firebase.google.com/) and select the NasserNet project.
- [ ] Go to **Build → Authentication**. If shown, click **Get started**.
- [ ] Open the **Sign-in method** tab → **Add new provider** → **Email/Password**.
- [ ] Turn on **Email/Password** (leave **Email link (passwordless sign-in)** off) → **Save**.
- [ ] Optional for deployed admin login: under **Authentication → Settings → Authorized domains**, add your production frontend domain (for example `nassernet.vercel.app`).

Email/Password is only needed for admin login. Do not expose a public admin sign-up form;
create admin accounts manually in the next step.

## 2. Create the first admin user

- [ ] In **Authentication → Users**, click **Add user**.
- [ ] Enter the admin email address and a strong password → **Add user**.
- [ ] Copy the new user's **UID** if you want to reference it later (the script looks the user up by email).

You will grant this account the `admin=true` custom claim after the backend `.env`
has the service-account credentials (section 4). From the repository root:

```powershell
.\backend\.venv\Scripts\python.exe scripts\set_admin_claim.py admin@example.com
```

Expected output:

```text
Granted admin=true to admin@example.com (uid: <firebase-uid>).
The user must sign out and sign in again (or refresh their ID token) for the new claim to take effect.
```

The script preserves any existing custom claims and sets `admin: true`. It exits with an
error if the email does not exist in Firebase Authentication or if
`FIREBASE_CREDENTIALS_JSON` is not configured. Run it again with each additional admin
email. Afterward, the admin must sign out/in or the frontend must refresh the ID token
(`getIdToken(true)`) before the claim appears in new tokens.

## 3. Download the Firebase service-account key

- [ ] Open **Project settings** (gear icon) → **Service accounts**.
- [ ] Under **Firebase Admin SDK**, choose **Python** if asked, then click **Generate new private key**.
- [ ] Confirm with **Generate key**. A file named like
  `<project-id>-firebase-adminsdk-xxxxx-<hash>.json` downloads.
- [ ] Move it to a secure location outside the repository (or store its contents in a password
  manager). Treat it like a password: it can access your whole Firebase project.
- [ ] Do not commit it, attach it to tickets, paste it into a frontend file, or expose it through
  any `VITE_*` variable. The root `.gitignore` ignores common service-account filenames as a
  safety net, but keep the file out of the repo anyway.

The downloaded JSON contains the values you need for the backend:

- `project_id` → also shown as **Project ID** in **Project settings → General**
- the whole JSON object → `FIREBASE_CREDENTIALS_JSON` (stored as one single-line string)
- `client_email`, `private_key`, etc. stay inside `FIREBASE_CREDENTIALS_JSON`; they are not
  separate environment variables.

## 4. Fill in `backend/.env`

From the repository root:

```powershell
cd backend
Copy-Item .env.example .env
```

Open `backend/.env` and replace the placeholders:

| Variable | Where the value comes from |
| --- | --- |
| `ENV` | `development` locally; `production` on the deployed backend |
| `ALLOWED_ORIGINS` | Locally `http://localhost:5173,http://127.0.0.1:5173`. In production use the real frontend origin(s), comma-separated, no trailing slash. |
| `FIREBASE_PROJECT_ID` | Firebase **Project settings → General → Project ID** (same as `project_id` in the service-account JSON). |
| `FIREBASE_CREDENTIALS_JSON` | The entire downloaded service-account JSON as **one single-line string**. See below. |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary Console → **Home → Dashboard** → **Product Environment** → **Cloud name**. Alternative: **Settings → API Keys**. See the Cloudinary details below. |
| `CLOUDINARY_API_KEY` | Same Cloudinary credentials panel, or **Settings → API Keys** → **API Key**. |
| `CLOUDINARY_API_SECRET` | Same panel → **API Secret** (you may need to confirm an email code to reveal it). Keep it server-side only. |
| `TELEGRAM_BOT_TOKEN` | Token from Telegram **@BotFather** for your order-notification bot. |
| `TELEGRAM_CHAT_ID` | Numeric chat/channel ID where the bot sends new-order notifications (for example from a `getUpdates` call or a chat-ID helper bot). |

### Where to find the Cloudinary values

1. Sign in at [console.cloudinary.com](https://console.cloudinary.com/) and make sure the
   correct **product environment** is selected. Free accounts have one; paid accounts can
   have separate development/production environments with different credentials.
2. Open **Home → Dashboard** ([direct link](https://console.cloudinary.com/app/home/dashboard)).
   In the **Product Environment** / **Product Environment Credentials** area, copy the
   **Cloud name**.
3. Alternatively, open **Settings → API Keys**
   ([direct link](https://console.cloudinary.com/app/settings/api-keys)); the page lists the
   Cloud name together with the API key/secret pairs. Use the key pair that belongs to the
   selected product environment.

The Cloud name is the short public identifier for the environment, for example
`my-store` or `dxxxxxxxx`. It is **not** the API key, account email, or full delivery URL.
Copy it exactly without `https://`, `res.cloudinary.com/`, a path, or a trailing slash.

```dotenv
CLOUDINARY_CLOUD_NAME=my-store
CLOUDINARY_API_KEY=123456789012345
CLOUDINARY_API_SECRET=your-api-secret
```

Cloudinary uses the cloud name in every delivery URL, such as
`https://res.cloudinary.com/my-store/image/upload/...`. The cloud name and API key are not
secret (the cloud name is visible in public media URLs), but the API secret must remain
server-side and must never use a `VITE_*` variable.

### Formatting `FIREBASE_CREDENTIALS_JSON`

In `backend/.env`, the value must be on one line, wrapped in single quotes, for example:

```dotenv
FIREBASE_CREDENTIALS_JSON='{"type":"service_account","project_id":"your-project-id","private_key":"-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n",...}'
```

Keep the JSON double quotes and keep the two-character `\n` escapes inside `private_key`
(do not turn them into real line breaks). The single quotes tell `python-dotenv` to keep
the value literal without expanding `$` or backslashes.

Optional Windows PowerShell helper: after creating `backend/.env`, run this from
`backend/` with the path to your downloaded key file. It minifies the JSON and updates only
the `FIREBASE_CREDENTIALS_JSON` line:

```powershell
$keyPath = 'C:\Users\zaidz\Downloads\your-project-firebase-adminsdk-xxxxx.json'
$json = Get-Content -Raw $keyPath | ConvertFrom-Json | ConvertTo-Json -Compress -Depth 20
$envPath = (Resolve-Path .env).Path
$content = Get-Content -Raw $envPath
$content = [regex]::Replace(
    $content,
    '(?m)^FIREBASE_CREDENTIALS_JSON=.*$',
    { param($match) "FIREBASE_CREDENTIALS_JSON='" + $json + "'" }
)
[IO.File]::WriteAllText($envPath, $content, [Text.UTF8Encoding]::new($false))
```

Then restart the backend so settings are reloaded. Quick local sanity check from `backend/`:

```powershell
.\.venv\Scripts\python.exe -c "from app.core.firebase import get_db; print('Firestore project:', get_db().project)"
```

### Production / Vercel backend variables

In the Vercel project settings, add the same backend variables under **Settings →
Environment Variables**. For `FIREBASE_CREDENTIALS_JSON`, paste the raw single-line JSON
as the value (no surrounding single quotes), and set `ENV=production`,
`ALLOWED_ORIGINS=https://your-frontend-domain`, and your Cloudinary/Telegram values.
Do not upload the service-account file to the repository.

## 5. Fill in `frontend/.env`

In the Firebase Console, open **Project settings → General → Your apps**. If there is
no web app yet, click the **Web** icon (`</>`), register the app (Hosting is not required), and
copy the `firebaseConfig` object. Then:

```powershell
cd ..\frontend
Copy-Item .env.example .env
```

Fill in `frontend/.env` from `firebaseConfig`:

| Frontend variable | Where the value comes from |
| --- | --- |
| `VITE_SITE_URL` | `http://localhost:5173` locally; your deployed frontend URL in production. |
| `VITE_API_URL` | `http://localhost:8000/api/v1` locally; your deployed backend URL ending in `/api/v1` in production. |
| `VITE_FIREBASE_API_KEY` | `firebaseConfig.apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `firebaseConfig.authDomain` (usually `<project-id>.firebaseapp.com`) |
| `VITE_FIREBASE_PROJECT_ID` | `firebaseConfig.projectId` |
| `VITE_FIREBASE_APP_ID` | `firebaseConfig.appId` (looks like `1:1234567890:web:abcdef...`) |

Only these public web-app values belong in the frontend. **Never** put
`FIREBASE_CREDENTIALS_JSON`, `CLOUDINARY_API_SECRET`, `TELEGRAM_BOT_TOKEN`,
`CLOUDINARY_API_KEY`, or any other backend secret in `frontend/.env` or behind a `VITE_*`
name — Vite embeds `VITE_*` values into the public browser bundle. The Firebase web
`apiKey` is a public client identifier, not the server service-account key; access is
controlled by Firebase Authentication and the Firestore rules below.

## 6. Publish the Firestore security rules

The rules live at the repository root in `firestore.rules`. They enforce:

- **Default deny** for every path and subcollection.
- **Products**: readable by everyone (including signed-out visitors); no client writes.
- **Reviews**: readable by everyone only when `status == "approved"`; pending/rejected
  reviews stay private; no client writes.
- **Orders, events, admin data, and all other collections**: no client reads or writes,
  even for signed-in users with the `admin` claim.
- **All writes** happen through the FastAPI backend, which uses the Firebase Admin SDK and
  therefore bypasses these rules. The browser never writes to Firestore directly.

Publish them in one of these ways:

- **Firebase Console (simplest):** **Firestore Database → Rules**, replace the contents
  with `firestore.rules`, then click **Publish**.
- **Firebase CLI** (if the repo is linked to your Firebase project via `firebase.json` and
  `.firebaserc`): from the repository root run
  `firebase deploy --only firestore:rules`.

The rules file has been added locally, but it is not deployed to your Firebase project
until you publish it with one of the steps above.
