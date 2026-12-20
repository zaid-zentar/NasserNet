# Backend

FastAPI service for NasserNet (Python 3.11). It is the only layer that accesses Firebase Firestore with privileged credentials and serves the storefront and admin clients.

- `app/main.py` — FastAPI app, `/health`, CORS, error handlers, and structured request logging
- `app/core/` — `config.py` (pydantic-settings), `logging.py` (JSON logs + middleware), `firebase.py`, and `security.py` (Firebase ID-token auth and the `require_admin` dependency)
- `app/routers/` → `app/services/` → `app/repositories/` — HTTP routes, business rules, and Firestore access. The product catalog (products and categories) is implemented; orders, reviews, analytics, and settings are still placeholders
- `app/schemas/` — Pydantic models mirroring `docs/data-model.md`, plus admin request bodies
- `tests/` — pytest suite; catalog tests run against in-memory repositories (`tests/fakes.py`), so no Firebase project is needed
- `requirements.txt` — pinned dependencies for Python 3.11
- `.env.example` — environment template (`backend/.env` is git-ignored)

## Run locally (Windows PowerShell)

```powershell
cd C:\Users\zaidz\Desktop\web\NasserNet\backend
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc
- Health check: http://localhost:8000/health

Calling `.\.venv\Scripts\python.exe` directly avoids PowerShell execution-policy issues with `Activate.ps1`. If you prefer an activated shell, run `Set-ExecutionPolicy -Scope Process Bypass` once in that PowerShell window, then `.\.venv\Scripts\Activate.ps1`.

## Catalog API

Public (no auth):

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/categories` | All categories by ascending `order` |
| GET | `/categories/{slug}` | One category |
| GET | `/products` | Active products. Query: `category` (slug), `featured`, `sort` (`newest`, `price_asc`, `price_desc`, `best_selling`), `limit` (1–100, default 20), `cursor`. Returns `{ items, nextCursor }` |
| GET | `/products/{slug}` | One active product (inactive → 404) |

`/products` only accepts filter/sort combinations that have a composite index in
`firestore.indexes.json`: any sort with no filter; `category` with `newest` or a price sort;
`featured` with `newest`. Anything else returns 400.

Admin (`Authorization: Bearer <Firebase ID token>` of a user with the `admin=true` claim,
set with `scripts/set_admin_claim.py`; missing/invalid token → 401, not admin → 403):

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/admin/products` | All products newest first. Query: `isActive`, `categoryId`, `limit`, `cursor` |
| POST | `/admin/products` | Create. Backend sets `discountPercent`, counters, timestamps |
| GET / PATCH / DELETE | `/admin/products/{id}` | PATCH sends only changed fields; DELETE is permanent (PATCH `isActive: false` to hide instead) |
| POST | `/admin/categories` | Create |
| GET / PATCH / DELETE | `/admin/categories/{id}` | DELETE returns 409 while products still use the category |

Slugs must be unique (409 on clash); `categoryId` must exist (422).

## Tests and lint

```powershell
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
```

Configuration is read from environment variables, falling back to `backend/.env`. On Vercel, set the same variables in the project settings and store the whole Firebase service-account JSON in `FIREBASE_CREDENTIALS_JSON` as a single-line string.
