# NasserNet

NasserNet is a Cash on Delivery (COD) online store built for the Moroccan market. This monorepo holds the React storefront/admin client, the FastAPI backend, and project documentation.

> **Status:** foundation in progress — the frontend scaffold and the FastAPI health/API skeleton are in place; business features are not implemented yet.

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

### Backend (Python 3.11)

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Runs at http://localhost:8000 with Swagger UI at http://localhost:8000/docs and health check at http://localhost:8000/health. See `backend/README.md` for tests and lint commands.

`.env` files (other than `.env.example`) and service-account keys are ignored by Git. **Never commit real secrets or credentials.**
