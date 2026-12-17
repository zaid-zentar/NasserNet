# Backend

FastAPI service for NasserNet (Python 3.11). It is the only layer that accesses Firebase Firestore with privileged credentials and serves the storefront and admin clients.

- `app/main.py` — FastAPI app, `/health`, CORS, error handlers, and structured request logging
- `app/core/` — `config.py` (pydantic-settings), `logging.py` (JSON logs + middleware), and Firebase/security setup
- `app/routers/`, `schemas/`, `services/`, `repositories/`, `utils/` — domain layers to be implemented
- `tests/` — pytest suite covering config, errors, CORS, health, docs, and logging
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

## Tests and lint

```powershell
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
```

Configuration is read from environment variables, falling back to `backend/.env`. On Vercel, set the same variables in the project settings and store the whole Firebase service-account JSON in `FIREBASE_CREDENTIALS_JSON` as a single-line string.
