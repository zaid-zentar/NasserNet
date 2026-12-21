# Core

Cross-cutting backend infrastructure:

- `config.py` — typed `Settings` (pydantic-settings) loaded from environment variables and `backend/.env`; parses `ALLOWED_ORIGINS` and validates `FIREBASE_CREDENTIALS_JSON`
- `logging.py` — JSON structured logging (`JsonFormatter`, `configure_logging`) and `RequestLoggingMiddleware` with request IDs
- `security.py` — verifies Firebase ID tokens (`get_current_user`) and enforces the `admin=true` custom claim (`require_admin`, `AdminUser`)
- `firebase.py` — lazy, process-wide singleton Firebase Admin app and Firestore client initialized from `FIREBASE_CREDENTIALS_JSON`; exposes `get_app()` and `get_db()`
- `rate_limit.py` — slowapi per-IP limits: 120 requests/minute across public routes (an app-wide dependency), `order_create_limit` (5 per 10 minutes) and `review_submit_limit` (3 per hour) decorators for those routes; routes guarded by `require_admin` are exempt
- `middleware.py` — `SecurityHeadersMiddleware` (nosniff, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, HSTS) and `BodySizeLimitMiddleware` (413 above `MAX_REQUEST_BODY_BYTES`)

Free-text sanitization lives in `app/utils/sanitize.py` (`sanitize_text`, and the `CleanStr` / `CleanMultilineStr` Pydantic types used by the order and review schemas).
