# Frontend source

Application source for the NasserNet web client.

| Path          | Responsibility                                             |
| ------------- | ---------------------------------------------------------- |
| `App.tsx`     | Root application component (currently the blank home page) |
| `components/` | Reusable UI and feature components                         |
| `pages/`      | Route-level screens for shop and admin                     |
| `layouts/`    | Shared page shells                                         |
| `hooks/`      | Reusable React hooks                                       |
| `lib/`        | API client, Firebase setup, utilities, formatters          |
| `store/`      | Client state, including the cart                           |
| `i18n/`       | Translation setup and locale files (`ar`, `fr`, `en`)      |
| `styles/`     | Tailwind entry point, theme tokens, and global styles      |
| `test/`       | Vitest setup shared by test files                          |
