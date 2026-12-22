# NasserNet

NasserNet is a Cash on Delivery (COD) online store built for the Moroccan market. This monorepo holds the React storefront/admin client, the FastAPI backend, and project documentation.

> **Status:** storefront, admin and API are complete and tested locally; not deployed. See `docs/progress.md`.

## Structure

| Path | Role |
| --- | --- |
| `frontend/` | React (Vite + TypeScript) customer storefront and admin dashboard |
| `backend/` | FastAPI API for catalog, orders, reviews, analytics, auth, and administration |
| `docs/` | Architecture, API, data model, and operations documentation |

## Planned stack

- **Frontend:** React, Vite, TypeScript, Tailwind CSS; Arabic, French, and English (RTL/LTR)
- **Backend:** FastAPI (Python 3.11), Pydantic v2, Firebase Admin, Cloudinary, SlowAPI
- **Database:** Firebase Firestore (accessed only by the backend)
- **Payments:** Cash on Delivery only
- **Market:** Morocco, prices in MAD

## Local setup

### Frontend

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Runs at http://localhost:5173. See `frontend/README.md` for scripts and conventions.

### Everything at once, without any account

After installing both parts below, `npm --prefix frontend run demo` starts the storefront
(http://127.0.0.1:5173), the API (port 8000) and a local sign-in with sample products in
memory. The test accounts are in `scripts/emulator_users.json`.

### Backend (Python 3.11)

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Runs at http://localhost:8000 with Swagger UI at http://localhost:8000/docs and health check at http://localhost:8000/health. See `backend/README.md` for tests and lint commands.

`.env` files (other than `.env.example`) and service-account keys are ignored by Git. **Never commit real secrets or credentials.**
