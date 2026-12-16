# Frontend

React 19 + Vite 8 + TypeScript client for NasserNet: the customer storefront and the admin dashboard. Styling uses Tailwind CSS v4 with a CSS-first theme and RTL-ready logical utilities, and the UI is planned for Arabic, French, and English.

## Getting started

Requires Node.js 22.12 or newer.

1. `npm install`
2. Copy `.env.example` to `.env` and fill in the values (keys are typed in `src/vite-env.d.ts`).
3. `npm run dev`

## Scripts

| Script            | What it does                                          |
| ----------------- | ----------------------------------------------------- |
| `npm run dev`     | Start the Vite dev server                             |
| `npm run build`   | Type-check and create the production build in `dist/` |
| `npm run preview` | Serve the production build locally                    |
| `npm run test`    | Run Vitest once (`test:watch` for watch mode)         |
| `npm run lint`    | Lint with ESLint                                      |
| `npm run format`  | Format with Prettier (`format:check` to verify)       |

## Structure

- `public/` — static assets copied as-is at build time
- `src/` — application source (`components/`, `pages/`, `layouts/`, `hooks/`, `lib/`, `store/`, `i18n/`, `styles/`, `test/`)
- `src/styles/theme.css` — theme tokens (colors, fonts, radius, shadows)
- `src/styles/index.css` — Tailwind entry point and base styles

## Conventions

- The `@/` import alias points to `src/`.
- TypeScript runs in strict mode.
- Use logical utilities (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`) instead of left/right utilities.
- Firebase is used for admin login only. Never commit `.env` files or service-account keys.
