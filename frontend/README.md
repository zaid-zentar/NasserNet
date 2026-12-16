# Frontend

React + Vite + TypeScript client for NasserNet: the customer storefront and the admin dashboard.

- `public/` — static assets copied as-is at build time.
- `src/` — application source (components, pages, layouts, hooks, lib, store, i18n, styles).

The UI supports Arabic, French, and English, and talks to the FastAPI backend via `VITE_API_BASE_URL`. Cash on Delivery is the only payment method.
