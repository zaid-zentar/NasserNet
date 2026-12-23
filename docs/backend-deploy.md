# Deploying the backend

The FastAPI app in `backend/` runs unchanged on **Vercel** (serverless, the main target)
or in **Docker** (Render or any container host, the fallback). Both read configuration
only from environment variables; nothing is written to disk.

## Environment variables

Set these in the Vercel project (Settings → Environment Variables) or the Render
service (Environment). Values are plain strings.

| Variable | Required | Value |
| --- | --- | --- |
| `ENV` | yes | `production`. (`development` turns on `/docs`; `staging` and `test` also exist.) |
| `ALLOWED_ORIGINS` | yes | The storefront origins, comma-separated, no trailing slash, e.g. `https://nassernet.ma,https://www.nassernet.ma`. `*` is refused in production. |
| `FIREBASE_PROJECT_ID` | yes | The Firebase project ID. |
| `FIREBASE_CREDENTIALS_JSON` | yes | The whole service-account JSON on **one line** (Firebase console → Project settings → Service accounts → Generate new private key). |
| `CLOUDINARY_CLOUD_NAME` | yes for image uploads | Cloudinary cloud name. |
| `CLOUDINARY_API_KEY` | yes for image uploads | Cloudinary API key (public). |
| `CLOUDINARY_API_SECRET` | yes for image uploads | Cloudinary API secret. Only used server-side to sign uploads. |
| `TELEGRAM_BOT_TOKEN` | **optional** | Bot token from @BotFather, e.g. `123456789:AA...`. Leave empty (or the `your-bot-token` placeholder) to keep notifications off. |
| `TELEGRAM_CHAT_ID` | **optional** | Chat or channel ID, e.g. `-1001234567890` or `@nassernet_admin`. Both Telegram variables must be set for notifications. |
| `TRUST_PROXY_HEADERS` | yes behind a proxy | `true` on Vercel and Render, so rate limits count the real client IP from `X-Forwarded-For`. Keep `false` when the app is reached directly. |
| `CLIENT_IP_HEADER` | on Render | `CF-Connecting-IP`: read before `X-Forwarded-For`, whose last entry there is a proxy. Only set it to a header the host always overwrites. |
| `NOTIFY_BEFORE_RESPONSE` | on Cloud Run and Vercel | `true`: send the Telegram message before answering, because these hosts pause the app afterwards. |
| `RATE_LIMIT_ENABLED` | no | `true` (default). |
| `RATE_LIMIT_STORAGE_URI` | no | `memory://` (default): counters per instance. For limits shared across instances use `redis://host:6379` and add the `redis` package to `requirements.txt`. |
| `MAX_REQUEST_BODY_BYTES` | no | Default `1048576` (1 MiB). |

Telegram is optional by design: until both Telegram variables hold real values, every
notification is skipped, one info line is logged per instance, and no response changes.
To turn it on later, fill in the two variables and redeploy (or restart the service).

On Vercel, set the same values for **Production** and, if you use them, **Preview**
(with a Preview-only `ALLOWED_ORIGINS`).

## Vercel

1. Import the repository and set **Root Directory** to `backend`.
2. Framework preset: **Other**. No build command is needed; Vercel installs
   `requirements.txt` (runtime dependencies only; test tools are in
   `requirements-dev.txt`).
3. Add the environment variables above, then deploy.
4. Point the storefront's `VITE_API_URL` to `https://<your-backend>.vercel.app/api/v1`.

How it is wired:

- `api/index.py` imports `app.main.app`; `vercel.json` rewrites every path to it and
  leaves tests and caches out of the bundle.
- Firebase initializes lazily on the first request that needs it (no work at import), so
  cold starts stay short and `/health` never touches Firestore.
- Logs are single-line JSON on stdout with a `request_id` in every line; phone numbers,
  tokens and secrets are redacted before they are written.

Things to know on serverless:

- In-memory state is per instance: the rate-limit counters (unless Redis is set), the
  60-second dashboard cache and the 10-second `/ready` cache.
- Telegram messages are normally sent just after the response. Serverless platforms may
  freeze the instance at that moment, so set `NOTIFY_BEFORE_RESPONSE=true` there.

## Docker (Render or any host)

```powershell
docker build -t nassernet-api backend
docker run --rm -p 8000:8000 --env-file backend/.env nassernet-api
```

On Render: **New → Web Service**, connect the repository, **Root Directory** `backend`,
**Runtime** Docker. Render sets `PORT`; the image listens on it. Set **Health Check Path**
to `/health` (not `/ready`: each `/ready` check is a billed Firestore read). Add the
environment variables above, with `TRUST_PROXY_HEADERS=true`.

The image runs `uvicorn app.main:app` as an unprivileged user on Python 3.11.

## After the first deploy

- `GET /health` returns `{"status": "ok", ...}`.
- `GET /ready` returns `{"status": "ready", "firestore": "ok"}`; a 503 means the
  Firebase variables are wrong or Firestore is unreachable.
- `/docs` is 404 in production (set `ENV=development` on a preview to see it).
- Deploy the Firestore rules and indexes: `firebase deploy --only firestore`.
- Enable the TTL policies for `events` and `eventDedupe` (see
  [data-model.md](data-model.md#retention-ttl-policies)).
- Grant the first admin with `scripts/set_admin_claim.py`.
