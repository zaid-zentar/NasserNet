// Screenshots every page in ar/fr/en at 360, 768 and 1440 px and checks each
// one for horizontal overflow, broken images, missing fonts and console errors.
//
//   npm run dev:mock            (in another terminal)
//   node scripts/screenshots.mjs [baseUrl] [--only=home,shop] [--langs=ar] [--widths=360]
//
// Output: ../docs/screenshots/<lang>/<width>/<page>.jpg and report.json
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = join(root, 'docs', 'screenshots')
const args = process.argv.slice(2)
const base = args.find((a) => a.startsWith('http')) ?? 'http://127.0.0.1:5173'
const opt = (name) =>
  args
    .find((a) => a.startsWith(`--${name}=`))
    ?.split('=')[1]
    ?.split(',')
const LANGS = opt('langs') ?? ['ar', 'fr', 'en']
const WIDTHS = (opt('widths') ?? ['360', '768', '1440']).map(Number)
const HEIGHTS = { 360: 780, 768: 1024, 1440: 900 }

const cartSeed = [
  {
    key: 'p-001::M::',
    productId: 'p-001',
    slug: 'kaftan-zellige',
    title: {
      fr: 'Caftan brodé Majorelle',
      en: 'Majorelle embroidered kaftan',
      ar: 'قفطان مطرز ماجوريل',
    },
    image: 'local:products/kaftan-zellige-1',
    price: 649,
    priceBefore: 890,
    stock: 4,
    qty: 1,
    variant: { size: 'M', color: null },
  },
  {
    key: 'p-013::::',
    productId: 'p-013',
    slug: 'teapot-silver',
    title: { fr: 'Théière berrad ciselée', en: 'Engraved berrad teapot', ar: 'براد منقوش' },
    image: 'local:products/teapot-silver-1',
    price: 239,
    priceBefore: 320,
    stock: 38,
    qty: 2,
    variant: null,
  },
]
const orderSeed = {
  id: 'o-x',
  publicCode: 'NN-2026-001241',
  items: [
    {
      productId: 'p-001',
      title: cartSeed[0].title,
      price: 649,
      qty: 1,
      variant: { size: 'M', color: null },
    },
  ],
  customer: {
    fullName: 'Salma Bennani',
    phone: '0612345678',
    city: 'Casablanca',
    address: '12 Rue Ibn Batouta',
    notes: '',
  },
  subtotal: 649,
  deliveryFee: 0,
  total: 649,
  paymentMethod: 'cod',
  status: 'new',
  adminNotes: '',
  lang: 'fr',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
}

const desktop = (w) => w >= 1024
/** [name, path, { cart, consent, admin, action(page, width) }] */
const PAGES = [
  ['home', '/'],
  ['shop', '/shop'],
  ['category', '/category/fashion'],
  ['search', '/shop?q=caftan'],
  ['shop-empty', '/shop?q=zzzz'],
  [
    'shop-filters',
    '/shop?sale=1&min=200',
    {
      action: async (p, w) =>
        !desktop(w) &&
        (await p
          .getByRole('button', { name: /filt|تصفية/i })
          .first()
          .click()),
    },
  ],
  ['product', '/product/kaftan-zellige'],
  ['product-tech', '/product/headphones-studio'],
  ['product-missing', '/product/does-not-exist'],
  [
    'cart-drawer',
    '/',
    {
      cart: true,
      action: async (p) => p.locator('header button:has(svg.lucide-shopping-bag)').click(),
    },
  ],
  ['cart', '/cart', { cart: true }],
  ['cart-empty', '/cart'],
  ['checkout', '/checkout', { cart: true }],
  [
    'checkout-errors',
    '/checkout',
    { cart: true, action: async (p) => p.locator('main form button[type=submit]').last().click() },
  ],
  ['order-success', `/order/success/${orderSeed.publicCode}`, { order: true }],
  [
    'track',
    '/track?code=NN-2026-001240',
    {
      action: async (p) => {
        await p.locator('input[type=tel]').fill('0612345678')
        await p.locator('main form button[type=submit]').click()
      },
    },
  ],
  ['about', '/about'],
  ['contact', '/contact'],
  ['privacy', '/privacy'],
  ['terms', '/terms'],
  ['returns', '/returns'],
  ['cookie-banner', '/', { consent: false }],
  [
    'cookie-settings',
    '/',
    {
      action: async (p) =>
        p.evaluate(() =>
          [...document.querySelectorAll('footer button')]
            .find((b) => /cookie|الارتباط/i.test(b.textContent))
            ?.click(),
        ),
    },
  ],
  ['not-found', '/nope'],
  [
    'search-suggest',
    '/',
    {
      action: async (p) => {
        await p.locator('header input[type=search]').fill('ca')
        await p.waitForTimeout(700)
      },
    },
  ],
  [
    'mega-menu',
    '/',
    { only: [1440], action: async (p) => p.locator('[aria-controls=mega-menu]').click() },
  ],
  [
    'category-drawer',
    '/',
    { only: [360, 768], action: async (p) => p.locator('header button').first().click() },
  ],
  ['admin-login', '/admin/login'],
  ['admin-dashboard', '/admin', { admin: true }],
  ['admin-orders', '/admin/orders', { admin: true }],
  [
    'admin-order-detail',
    '/admin/orders',
    {
      admin: true,
      action: async (p, w) =>
        desktop(w)
          ? p.locator('tbody tr').first().click()
          : p.locator('main ul li button').first().click(),
    },
  ],
  ['admin-products', '/admin/products', { admin: true }],
  ['admin-product-form', '/admin/products/p-001', { admin: true }],
  ['admin-product-new', '/admin/products/new', { admin: true }],
  ['admin-categories', '/admin/categories', { admin: true }],
  ['admin-reviews', '/admin/reviews', { admin: true }],
  ['admin-settings', '/admin/settings', { admin: true }],
  [
    'admin-notifications',
    '/admin',
    { admin: true, action: async (p) => p.locator('header button[aria-haspopup=true]').click() },
  ],
]

const only = opt('only')
const browser = await chromium.launch()
const report = []

for (const lang of LANGS) {
  for (const width of WIDTHS) {
    const dir = join(outDir, lang, String(width))
    mkdirSync(dir, { recursive: true })
    for (const [name, path, o = {}] of PAGES) {
      if (only && !only.includes(name)) continue
      if (o.only && !o.only.includes(width)) continue
      const ctx = await browser.newContext({
        viewport: { width, height: HEIGHTS[width] },
        deviceScaleFactor: 1,
        reducedMotion: 'reduce',
      })
      await ctx.addInitScript(
        ([lang, cart, consent, admin, order, cartSeed, orderSeed]) => {
          localStorage.setItem('nn-lang', lang)
          if (consent)
            localStorage.setItem(
              'nn-consent-v1',
              JSON.stringify({ analytics: false, at: '2026-01-01' }),
            )
          if (cart) localStorage.setItem('nn-cart-v1', JSON.stringify(cartSeed))
          if (admin) sessionStorage.setItem('nn-mock-admin', 'admin@nassernet.ma')
          if (order) sessionStorage.setItem('nn-last-order', JSON.stringify(orderSeed))
        },
        [lang, !!o.cart, o.consent !== false, !!o.admin, !!o.order, cartSeed, orderSeed],
      )
      const page = await ctx.newPage()
      const errors = []
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      page.on('pageerror', (e) => errors.push(String(e)))
      try {
        await page.goto(base + path, { waitUntil: 'networkidle' })
        await page.waitForTimeout(o.consent === false ? 1700 : 500)
        if (o.action) {
          await o.action(page, width)
          await page.waitForTimeout(900)
        }
        // Load lazy images before the full-page capture.
        await page.evaluate(async () => {
          document.querySelectorAll('img[loading=lazy]').forEach((i) => (i.loading = 'eager'))
          await Promise.all(
            [...document.images].map((i) =>
              i.complete ? null : new Promise((r) => ((i.onload = r), (i.onerror = r))),
            ),
          )
          await document.fonts.ready
        })
        const checks = await page.evaluate(() => {
          const overflow = document.documentElement.scrollWidth - window.innerWidth
          const offenders =
            overflow > 1
              ? [...document.querySelectorAll('body *')]
                  .filter((el) => {
                    const r = el.getBoundingClientRect()
                    return (
                      r.width > 0 &&
                      (r.right > window.innerWidth + 1 || r.left < -1) &&
                      getComputedStyle(el).position !== 'fixed'
                    )
                  })
                  .filter(
                    (el) =>
                      !el.closest(
                        '.scrollbar-none, [class*=overflow-x-auto], [class*=overflow-hidden]',
                      ),
                  )
                  .slice(0, 5)
                  .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`)
              : []
          const broken = [...document.images]
            .filter((i) => i.complete && i.naturalWidth === 0)
            .map((i) => i.currentSrc || i.src)
          const fonts = [...document.fonts]
            .filter((f) => f.status === 'loaded')
            .map((f) => `${f.family} ${f.weight}`)
          return {
            overflow,
            offenders,
            broken,
            fonts: [...new Set(fonts)],
            dir: document.documentElement.dir,
            lang: document.documentElement.lang,
          }
        })
        const full = !/drawer|settings|menu|detail|notifications|suggest|filters|banner/.test(name)
        await page.screenshot({
          path: join(dir, `${name}.jpg`),
          fullPage: full,
          type: 'jpeg',
          quality: 60,
        })
        report.push({ lang, width, name, ...checks, errors })
        const flag =
          checks.overflow > 1 ||
          checks.broken.length ||
          errors.length ||
          checks.dir !== (lang === 'ar' ? 'rtl' : 'ltr')
        process.stdout.write(
          flag
            ? `\n! ${lang}/${width}/${name} ${JSON.stringify({ o: checks.overflow, off: checks.offenders, b: checks.broken, e: errors.slice(0, 2), dir: checks.dir })}\n`
            : '.',
        )
      } catch (e) {
        report.push({ lang, width, name, failed: String(e) })
        process.stdout.write(`\nX ${lang}/${width}/${name} ${String(e).slice(0, 200)}\n`)
      }
      await ctx.close()
    }
  }
}
await browser.close()
// Merge with an earlier report so partial runs (--only, --langs) keep the rest.
const reportPath = join(outDir, 'report.json')
const previous = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, 'utf8')) : []
const id = (r) => `${r.lang}/${r.width}/${r.name}`
const fresh = new Set(report.map(id))
writeFileSync(
  reportPath,
  JSON.stringify([...previous.filter((r) => !fresh.has(id(r))), ...report], null, 1),
)
console.log(`\n${report.length} screenshots, report in docs/screenshots/report.json`)
