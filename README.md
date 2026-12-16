# NasserNet

NasserNet is a Cash on Delivery (COD) online store built for the Moroccan market. This monorepo holds the React storefront/admin client, the FastAPI backend, and project documentation.

> **Status:** scaffolding only — application code has not been written yet.

## Structure

| Path | Role |
| --- | --- |
| `frontend/` | React (Vite + TypeScript) customer storefront and admin dashboard |
| `backend/` | FastAPI API for catalog, orders, reviews, analytics, auth, and administration |
| `docs/` | Architecture, API, data model, and operations documentation |

## Planned stack

- **Frontend:** React, Vite, TypeScript; Arabic, French, and English (RTL/LTR)
- **Backend:** FastAPI (Python), Pydantic
- **Database:** Firebase Firestore (accessed only by the backend)
- **Payments:** Cash on Delivery only
- **Market:** Morocco, prices in MAD

## Local setup

1. Copy `.env.example` to `.env` (and/or app-level `.env` files) and fill in local values.
2. Add Firebase credentials locally; `.env` files (other than `.env.example`) and service-account keys are ignored by Git.
3. Tooling manifests (Vite app, Python dependencies) will be added with the first implementation milestone.

**Never commit real secrets or credentials.**
