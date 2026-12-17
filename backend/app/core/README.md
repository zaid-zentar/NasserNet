# Core

Cross-cutting backend infrastructure:

- `config.py` — typed `Settings` (pydantic-settings) loaded from environment variables and `backend/.env`; parses `ALLOWED_ORIGINS` and validates `FIREBASE_CREDENTIALS_JSON`
- `logging.py` — JSON structured logging (`JsonFormatter`, `configure_logging`) and `RequestLoggingMiddleware` with request IDs
- `security.py` — authentication/authorization helpers and token verification (placeholder)
- `firebase.py` — lazy, process-wide singleton Firebase Admin app and Firestore client initialized from `FIREBASE_CREDENTIALS_JSON`; exposes `get_app()` and `get_db()`
