# Frontend redesign

Branch: `feat/frontend-redesign`. Only `frontend/` and `docs/` changed; nothing in `backend/`, `firestore.rules` or any backend env file was touched, and no real API is called.

## Run it

```bash
cd frontend
npm install
npm run dev:mock        # http://localhost:5173, VITE_USE_MOCK=true via .env.mock
```

`dev:mock` loads `frontend/.env.mock` (`VITE_USE_MOCK=true`) and runs the whole store on in-browser sample data. Only the dev server honours it: `npm run build` always uses the real API and never bundles the mock layer. Plain `npm run dev` calls the backend at `VITE_API_URL`; see [api-contract.md](api-contract.md) for which routes exist today and which screens wait for the backend.

Admin: open `/admin`. In mock mode any email and a password of 6+ characters signs in.

## What changed

**Foundation**

- Design tokens in `src/styles/theme.css` (Tailwind v4 `@theme`): colour, type scale, radii, shadows.
- Self-hosted fonts in `src/styles/fonts.css` (details below).
- Mock data layer: `src/lib/api` defines one `Api` interface; `src/mocks/mockApi.ts` implements it in the browser with seeded products, categories, reviews, orders and settings, simulated latency, and admin edits kept for the tab's lifetime. It is loaded as its own chunk.
- i18n: `ar`, `fr`, `en` with full translation files, lazy-loaded per language; `<html lang dir>` is set before first paint by an inline script, so Arabic never flashes LTR. All layout uses logical properties (`ms-*`, `start-*`), and directional icons flip in RTL.
- Cart in `src/store/cartStore.ts` (small external store, persisted in `localStorage`, no new dependency).
- Route-level code splitting for every page; animation features (`framer-motion` `LazyMotion` + `m`) load after first paint.

**Visual direction**

- Brand colour moved from the scaffold's teal to **Majorelle blue** `#2a3bc4` (the blue of the Majorelle garden, and the colour most associated with trust in payments). **Harissa** `#c22b12` is the single warm accent, used only for discounts, sale prices and stock urgency. **Saffron** `#f5b301` is reserved for the flash-deals band and rating stars, and **mint** `#0e7a5a` for cash-on-delivery reassurance. Text is ink `#0f1530`, panels mist `#f4f5f9`.
- One signature element: the eight-pointed **khatam** star from zellige tilework frames the hero products, shapes the category tiles (they rotate a half step on hover), the logo, the order-confirmed badge and the 404. Everything else stays quiet: white surfaces, 16–24 px radii, soft shadows, lucide icons throughout.
- To return to teal, change the `--color-brand-*` scale in `theme.css`; nothing else hard-codes the colour except the admin chart stroke.

**Customer site**

- Header: announcement bar rotating the store's messages (from settings), sticky header with large search (live suggestions for products, categories and popular terms, full keyboard support), language switcher, cart button with animated count and subtotal, desktop mega-menu (hover or click) with best sellers per category, mobile category drawer.
- Mobile bottom navigation (home, categories, search, cart, track).
- Mini-cart drawer with free-delivery progress, quantity steppers, remove with undo, totals and checkout.
- Home: hero carousel (swipe, dots, arrows, pause, auto-advance off under reduced motion) with two promo tiles, trust bar, khatam category tiles, flash deals with a midnight countdown, best sellers grid, two brand banners, new arrivals rail, rich footer.
- Product cards: 4:5 image with second image on hover, discount badge, struck-through old price, sale price, stars and count, "only X left", quick add (or "choose options" for products with sizes).
- Product page: gallery with thumbnails, hover lens zoom and full-screen zoom on desktop, swipe strip on mobile; sticky buy box on desktop, sticky add-to-cart bar on mobile; size picker; COD, delivery and returns block; WhatsApp order link; tabs (description, delivery and returns, reviews with star distribution); related products.
- Shop and category pages: filter sidebar on desktop, bottom-sheet filters on mobile, sort, active filter chips, skeleton loading, pagination, empty and error states. `/shop?sale=1` is the deals page; `?q=` is search.
- Cart page, single-page checkout (validated Moroccan phone, city list in Latin and Arabic, COD as the only payment, sticky summary, big confirm button with "Pay when your order arrives"), order success with copyable order number and next steps, order tracking by number + phone with a status timeline.
- About, Contact (WhatsApp first, plus a form), Privacy, Terms of sale, Returns (with an on-page table of contents), 404 with search, cookie banner and cookie settings dialog (essential always on, analytics opt-in), loading, empty and error states, route error page.

**Admin** (same fonts, tokens and spacing; table on desktop, cards on mobile)

- Login, dashboard (KPIs, 14-day orders chart, orders by status, latest orders, top products), orders (status tabs with counts, search, detail drawer with call button, status change and internal notes), products (search, category filter, delete confirm), add/edit product (per-language title and description, prices, stock, sizes, visibility, image upload with preview, remove and "make cover", 5 MB and type checks), categories (edit drawer, delete is blocked while products use it), reviews moderation, settings (store, delivery, announcement bar per language, social links), notification bell.

## Images

All imagery is **original artwork generated locally** by `frontend/scripts/images/` (parametric SVG drawings rendered with the preinstalled Chromium). No third-party photos, logos or trademarks are used, so there is nothing to license: the files are part of this repository under the project's own terms.

Unsplash and Pexels were the planned sources, but this build environment's network blocks `images.unsplash.com` and `images.pexels.com`, so no photo could be downloaded. Real product photos will arrive through the admin upload (Cloudinary), and the components already optimise them.

| Folder | Files | Source | License |
| --- | --- | --- | --- |
| `public/images/hero/` | `hero-fashion`, `hero-tech`, `hero-home` | Generated (`scripts/images/art.mjs`) | Original work, project-owned |
| `public/images/banners/` | `banner-beauty`, `banner-bags` | Generated | Original work, project-owned |
| `public/images/categories/` | 8 files, one per category | Generated | Original work, project-owned |
| `public/images/products/` | 24 products × 2 views (studio + zellige-pattern detail) | Generated | Original work, project-owned |

Optimisation (`npm run images` rebuilds everything):

- WebP in three widths for every image (products 320/640/960, categories 160/320/480, hero 480/800/1200, banners 400/640/960); AVIF too for hero and banners, served through `<picture>`.
- `src/data/images.json` stores each image's intrinsic size, dominant colour and a 12 px blurred WebP; `src/components/ui/Img.tsx` uses them for `width`/`height` (no layout shift), the coloured blur placeholder, `srcset` + `sizes`, `loading="lazy"` (hero and first product images get `fetchpriority="high"` instead), and consistent `object-fit`.
- Decorative images use `alt=""`; product images use the product title in the active language (ar/fr/en come from the catalogue data).
- `src/lib/cloudinary.ts`: Cloudinary URLs get `f_auto,q_auto,dpr_1` plus `w_<n>` (and `ar_…,c_fill,g_auto` when an aspect ratio is given), a 320/640/960 `srcset`, and a tiny blurred placeholder, so uploaded photos are optimised the same way.

## Fonts

Self-hosted from `@fontsource` (no Google Fonts CDN). `src/styles/fonts.css` declares only what is used, each with `font-display: swap` and its `unicode-range`, so a subset is fetched only when the page contains those characters.

| Family | Weights | Subsets | Role |
| --- | --- | --- | --- |
| Inter | 400, 500, 600, 700 | latin, latin-ext | French/English body, UI, prices (tabular figures) |
| Bricolage Grotesque | 700, 800 | latin, latin-ext | French/English headings, logo |
| Cairo | 400, 600, 700, 800 | arabic, latin | Everything in Arabic (body and headings), digits inside Arabic text |

Why Bricolage Grotesque rather than Plus Jakarta Sans or Poppins: those two are geometric and round, and sit very close to Inter, so headings would barely differ from body text. Bricolage is a grotesque with slightly condensed proportions and ink-trap details: it reads as confident and a little hand-made, like a souk sign, gives prices and promo headlines punch at large sizes, and contrasts clearly with Inter. Its x-height and width are close to Cairo's, so a page keeps the same rhythm when switched to Arabic.

- Preloaded: `inter-latin-400` and `bricolage-grotesque-latin-800` (injected at build time by a small Vite plugin). Arabic files load on demand.
- Fallbacks: metric-matched `Inter Fallback`, `Bricolage Fallback` and `Cairo Fallback` faces (Arial/Tahoma with `size-adjust` and ascent/descent overrides) so text does not reflow when the web font arrives.
- Type scale in the theme: `text-display`, `text-h1`, `text-h2`, `text-h3`, `text-price-lg`, `text-price`, `text-base`, `text-sm`, `text-caption`. Arabic switches both font stacks to Cairo, uses line-height 1.75 for body and 1.4 for headings, and forces `letter-spacing: 0` on every element.

## Lighthouse (mobile, simulated throttling)

Run against `npm run dev:mock`.

**Before**: the scaffold had a single blank page (`<h1>NasserNet</h1>` and Google Fonts). Every route served that same page, so Shop, Product and Checkout did not exist yet.

| Page | Performance | Accessibility | Best practices | SEO |
| --- | --- | --- | --- | --- |
| Home (blank scaffold) | 100 | 100 | 96 | 91 |

**After** (two runs each; scores vary a few points between runs):

| Page | Performance | Accessibility | Best practices | SEO | LCP | CLS |
| --- | --- | --- | --- | --- | --- | --- |
| Home `/` | 92–96 | 100 | 100 | 100 | 0.8–2.2 s | 0 |
| Shop `/shop` | 90 | 100 | 100 | 100 | 3.2–3.4 s | 0 |
| Product `/product/kaftan-zellige` | 91–93 | 100 | 100 | 100 | 3.0–3.2 s | 0 |
| Checkout `/checkout` | 97–98 | 100 | 100 | 100 | 1.9–2.2 s | 0 |

Notes: Checkout was audited with an empty cart (Lighthouse starts with clean storage). Shop and Product LCP includes the mock layer's simulated 180–420 ms API latency before the first product image can be requested. What moved the scores: route chunk + locale + hero image preloading, lazy animation features, lazy mock layer, showing the cookie banner on first render (it had become a late LCP element), a minimum height on `<main>` (footer shift), contrast of the harissa red, and target sizes.

## Screenshots

`docs/screenshots/<lang>/<width>/<page>.jpg` for ar, fr, en at 360, 768 and 1440 px (JPEG, 1×), plus `report.json` with the automated checks for each shot: horizontal overflow, broken images, loaded font faces, console errors and `dir`. Regenerate with `node scripts/screenshots.mjs` while `npm run dev:mock` runs.

Found and fixed while reviewing: admin orders and products tables were cramped at 768 px (now cards below 1024 px), search suggestions truncated product names at 360 px (old price removed there), the "Sort by" label wrapped, an invalid `<div>` inside `<p>` in the shop header, and a dip in the dashboard chart from the demo data.

## Pages reviewed

Each at 360 / 768 / 1440 in ar (RTL), fr and en.

- [x] Home
- [x] Shop, category, search results, empty results, filters (sidebar and drawer)
- [x] Product (with sizes, without sizes, not found)
- [x] Cart drawer, cart page, empty cart
- [x] Checkout, checkout validation errors
- [x] Order success
- [x] Order tracking (with result)
- [x] About, Contact, Privacy, Terms of sale, Returns
- [x] Cookie banner, cookie settings
- [x] 404
- [x] Header, search suggestions, mega-menu (desktop), category drawer (mobile), footer, mobile bottom navigation
- [x] Admin: login, dashboard, orders, order detail drawer, products, edit product, new product, categories, reviews, settings, notification bell

## Not done / for later

- Real API client (`src/lib/api` has the interface; the non-mock implementation is a stub on purpose).
- Real product photography (see Images).
- Keyboard focus is visible everywhere (`:focus-visible` ring), but a full screen-reader pass on a real device is still worth doing.
