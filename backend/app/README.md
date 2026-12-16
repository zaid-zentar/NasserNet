# Backend application package

- `main.py` — FastAPI app factory, middleware, and router registration
- `core/` — configuration, security, Firebase Admin setup, and logging
- `routers/` — HTTP endpoints grouped by domain
- `schemas/` — Pydantic request/response models
- `services/` — business rules and use cases
- `repositories/` — Firestore data-access abstractions
- `utils/` — small shared helpers with no domain logic

Intended request flow: `router → service → repository → Firestore`.
