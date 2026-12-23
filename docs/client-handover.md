# Handing the store to the client and putting it online

**Order: link first, deploy second.** Create everything in the client's own accounts, put
those keys in the project, then deploy once. If you deploy with your accounts first, you
must redo every key, move the pictures and orders, and deploy again.

You guide; **the client creates each account with their own e-mail and types their own
passwords.** They should turn on two-step sign-in everywhere.

## What it costs

| Part | Service | Free allowance | Card needed |
| --- | --- | --- | --- |
| Shop and admin pages | Cloudflare Pages | Unlimited visits, 500 builds a month | No |
| API | Google Cloud Run | 2 million requests, 180,000 CPU-seconds a month | **Yes** |
| Database and admin sign-in | Firebase | 50,000 reads and 20,000 writes a day | With Cloud Run |
| Pictures | Cloudinary | 25 credits a month | No |
| Order alerts | Telegram | Free | No |

A small store normally stays at 0, but Cloud Run is not capped: data sent outside North
America and stored builds above 0.5 GB can cost a few cents. Step 1 adds a budget alert,
which warns but does not stop spending. Limits were checked in December 2026.

**Why not Vercel?** The code runs there, but its free plan is for personal, non-commercial
use. A store needs the paid plan.

**The client has no bank card?** Use Render for the API ([step 6B](#6b-api-on-render-no-card)).
It sleeps after 15 minutes without visitors and takes about a minute to wake, while the
shop gives up after 15 seconds: the first visitor sees an error. Render itself says not to
use its free plan for production. Use it for a demo, then pay its smallest plan ($7 a
month) or move to Cloud Run.

## Before you start

- Merge this branch into `main`, and work from the main project folder.
- Keep your own keys apart. Git ignores these copies:

  ```powershell
  Copy-Item backend\.env backend\.env.my-dev
  Copy-Item frontend\.env frontend\.env.my-dev
  ```

- This guide starts with an **empty** database, so your test orders do not follow. If the
  store already holds real products, read [Keeping existing data](#keeping-existing-data) first.

## 1. Firebase (client's Google account)

1. [console.firebase.google.com](https://console.firebase.google.com) → **Create a
   project**. Note the **Project ID**: it cannot be changed later.
2. **Authentication → Get started → Email/Password → Enable**. Then **Users → Add user**
   with the client's e-mail; the client types the password.
3. **Authentication → Settings → User actions** → untick **Enable create (sign-up)**.
4. **Firestore Database → Create database** → Standard edition, location `europe-west1`,
   production mode. The location cannot be changed later.
5. **Project settings → Your apps → Web (`</>`)** → register. Keep `apiKey`, `authDomain`,
   `projectId` and `appId`.
6. **Project settings → Service accounts → Generate new private key**. This file opens the
   whole database: never send it by chat or commit it.
7. For Cloud Run: **Upgrade** to the **Blaze** plan; the client enters the card. The free
   daily quota stays. In Google Cloud → **Billing → Budgets & alerts**, add a $1 budget.

## 2. Cloudinary (client's account)

Sign up at [cloudinary.com](https://cloudinary.com), then copy the **cloud name**, **API
key** and **API secret** from **Settings → API Keys**. Nothing else to configure: the app
creates its `nassernet/products` folder with the first upload.

## 3. Telegram (client's phone)

1. In Telegram, open **@BotFather** (blue tick) → `/newbot` → choose a name, then a
   username ending in `bot`. BotFather answers with the **token**. Treat it as a password.
2. Choose who gets the alerts:
   - **Only the client**: open the new bot and send it `hello`.
   - **A team**: create a private group and add the bot to it.
3. Find the chat ID. Paste the token when asked; nothing appears on screen, that is normal:

   ```powershell
   backend\.venv\Scripts\python.exe scripts\telegram_setup.py
   ```

   It prints `TELEGRAM_CHAT_ID=...`. Group IDs start with `-`; keep the sign.
4. Send a test message to that ID. The client must receive it:

   ```powershell
   backend\.venv\Scripts\python.exe scripts\telegram_setup.py --test=CHAT_ID
   ```

Each new order then sends its code, name, phone, city, total and items, and each new review
sends its text. These are customers' personal data, so keep the group small. If a group is
later upgraded to a "supergroup", its ID changes: run the script again.

## 4. Link the project and fill the database

1. Put the client's Firebase, Cloudinary and Telegram values in `backend\.env`.
   [firebase-setup.md](firebase-setup.md#formatting-firebase_credentials_json) has a command
   that writes the Firebase key on one line.
2. Check the target. It must print the **client's** project ID, not yours:

   ```powershell
   backend\.venv\Scripts\python.exe -c "import sys; sys.path.insert(0, 'backend'); from app.core.firebase import get_db; print(get_db().project)"
   ```

3. Publish the database rules and indexes. Sign in with the client's Google account:

   ```powershell
   npx firebase-tools@16.0.1 logout
   ```

   ```powershell
   npx firebase-tools@16.0.1 login
   ```

   ```powershell
   npx firebase-tools@16.0.1 deploy --only firestore --project CLIENT_PROJECT_ID
   ```

4. Create the settings and categories, then make the client an admin:

   ```powershell
   backend\.venv\Scripts\python.exe scripts\seed.py --project CLIENT_PROJECT_ID
   ```

   ```powershell
   backend\.venv\Scripts\python.exe scripts\set_admin_claim.py CLIENT_EMAIL
   ```

## 5. GitHub

The client creates a GitHub account. In your repository: **Settings → General → Danger
Zone → Transfer ownership**. Then the client adds you under **Settings → Collaborators** if
you still maintain the store. Do this before step 6, because the hosts connect to the
repository. Agree on payment first: the transfer hands over the code.

## 6A. API on Google Cloud Run

[console.cloud.google.com/run](https://console.cloud.google.com/run), signed in as the
client, with the **same project** selected.

1. **Connect repository** → **Cloud Build** → GitHub → choose the repository.
2. Branch `^main$`, build type **Dockerfile**, source location `/backend/Dockerfile` → **Save**.
3. Name `nassernet-api`, region `europe-west1`, **Allow public access**, **request-based**
   billing, minimum instances `0`, **maximum instances `1`**. One instance keeps the order
   limits exact and caps the cost.
4. **Containers → Variables & Secrets**, add:

| Variable | Value |
| --- | --- |
| `ENV` | `production` |
| `ALLOWED_ORIGINS` | `https://YOUR-SHOP.pages.dev` (the name for step 7), no final `/` |
| `TRUST_PROXY_HEADERS` | `true` |
| `NOTIFY_BEFORE_RESPONSE` | `true`. Without it, Cloud Run may pause before Telegram is told. |
| `FIREBASE_PROJECT_ID` | The client's project ID |
| `FIREBASE_CREDENTIALS_JSON` | The key on one line, **without** the outer single quotes |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | From step 2 |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | From step 3 |

5. **Create**. Then `https://YOUR-API/health` must say `ok` and `https://YOUR-API/ready`
   must say `ready`.

## 6B. API on Render (no card)

[render.com](https://render.com) → **New → Web Service** → the repository → **Root
Directory** `backend`, **Docker**, **Free**, region Frankfurt if offered, **Health Check
Path** `/health`. Same variables as 6A, except:

- `NOTIFY_BEFORE_RESPONSE` = `false`
- add `CLIENT_IP_HEADER` = `CF-Connecting-IP`. Without it, all customers may count as one
  visitor and share "5 orders per 10 minutes". Render does not document this header, so
  test it: load `https://YOUR-API/api/v1/categories` more than 120 times in a minute, until
  it answers 429. A phone on mobile data must still get the page.

## 7. Shop and admin on Cloudflare Pages

[dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages → Create
application** → **Continue to Pages** (at the bottom; the main button makes a Worker, which
needs other settings) → **Import an existing Git repository**.

| Setting | Value |
| --- | --- |
| Project name | The shop's address: `YOUR-SHOP` gives `YOUR-SHOP.pages.dev` |
| Production branch | `main` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory (advanced) | `frontend` |

| Variable | Value |
| --- | --- |
| `NODE_VERSION` | `22` |
| `VITE_SITE_URL` | `https://YOUR-SHOP.pages.dev` |
| `VITE_API_URL` | `https://YOUR-API/api/v1` |
| `VITE_WHATSAPP_NUMBER` | `+212...` |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | From step 1.5 |

These values are fixed at build time: after a change, redeploy. If the final address is not
the one in `ALLOWED_ORIGINS`, correct it in step 6 and deploy the API again.

## 8. Test before selling

1. The client signs in at `https://YOUR-SHOP.pages.dev/admin`.
2. Fill in **Settings**: WhatsApp, delivery fee, seller identity.
3. Add one real product with a picture. The picture must appear in the client's Cloudinary.
4. Order it from a phone. **Telegram must ring**, and the order must be in the admin.
5. Cancel the order: the stock comes back.
6. Finish the list in [owner-guide.md](owner-guide.md#before-you-open), which is also the
   client's daily manual.

No Telegram message? In the API logs, `telegram_not_configured` means a variable is missing
or misspelled, and `telegram_notification_failed` means a wrong token or chat ID, or that
the bot was removed or never got a first message.

## 9. Step back

1. The client creates a **new** Firebase key, replaces `FIREBASE_CREDENTIALS_JSON` on the
   host, checks `/ready`, then deletes the old key (Google Cloud → **IAM & Admin →
   Service Accounts → Keys**). Your computer then has no access left.
2. Do the same for the Cloudinary secret, and for the bot with BotFather's `/revoke`.
3. Delete the downloaded key file and restore your own settings:

   ```powershell
   Copy-Item backend\.env.my-dev backend\.env
   Copy-Item frontend\.env.my-dev frontend\.env
   ```

4. Sign out of the client's accounts: `npx firebase-tools@16.0.1 logout`, and your browser.
5. Keep your old Firebase and Cloudinary only while something still uses them.

## Later: a real domain

`YOUR-SHOP.pages.dev` is free and enough to sell. A domain such as `.ma` or `.com` is paid
yearly. Add it in Pages → **Custom domains**, then update `VITE_SITE_URL` and
`ALLOWED_ORIGINS` and redeploy both.

## Keeping existing data

If your current Firebase already holds the client's real products or orders, hand over that
project instead of creating one: Firebase → **Project settings → Users and permissions** →
add the client as **Owner**. When they can sign in to it, they remove you. Replace the
service-account key as in step 9.

Product pictures are different: their addresses contain **your** Cloudinary cloud name. Upload
them again from the admin after switching, and keep your Cloudinary account until then.
