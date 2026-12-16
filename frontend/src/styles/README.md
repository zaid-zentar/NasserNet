# Styles

- `index.css` — Tailwind CSS v4 entry point (`@import 'tailwindcss'`) and base layer styles.
- `theme.css` — design tokens declared with `@theme` (brand/accent/semantic colors, fonts, radius, shadows). Tailwind generates utilities from these tokens.

Use logical utilities (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`) instead of left/right utilities so layouts work in both LTR and RTL.
