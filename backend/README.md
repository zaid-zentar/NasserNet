# Backend

FastAPI service for NasserNet. It is the only layer that accesses Firebase Firestore with privileged credentials and serves the storefront and admin clients.

- `app/` — application package: `main.py`, `core/`, `routers/`, `schemas/`, `services/`, `repositories/`, `utils/`
- `tests/` — automated tests for the API and service layer

Planned domains: products, orders (Cash on Delivery only), reviews, analytics, admin, and auth. Configuration is read from environment variables (see `../.env.example`).
