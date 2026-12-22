/**
 * Shared helpers. Test data is created through the real admin API with a token
 * from the Auth emulator, so every test owns its products and orders.
 */
import { readFileSync } from 'node:fs'

import {
  expect,
  request,
  test as base,
  type APIRequestContext,
  type Locator,
  type Page,
} from '@playwright/test'

export { expect }

export type Lang = 'ar' | 'fr' | 'en'
type Json = Record<string, unknown>

const read = (path: string) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as Json
const LOCALES: Record<Lang, Json> = {
  ar: read('../src/i18n/locales/ar.json'),
  fr: read('../src/i18n/locales/fr.json'),
  en: read('../src/i18n/locales/en.json'),
}
export const USERS = read('../../scripts/emulator_users.json') as unknown as Record<
  'admin' | 'customer',
  { email: string; password: string }
>
export const API = 'http://127.0.0.1:8100/api/v1'

/** The text the UI shows for a translation key. */
export function text(lang: Lang, key: string, params: Record<string, string> = {}): string {
  const value = key.split('.').reduce<unknown>((o, k) => (o as Json)?.[k], LOCALES[lang])
  if (typeof value !== 'string') throw new Error(`No text for ${lang}:${key}`)
  return value.replace(/\{\{(\w+)\}\}/g, (_, name: string) => params[name] ?? '')
}

async function signIn(role: 'admin' | 'customer'): Promise<string> {
  const ctx = await request.newContext()
  const res = await ctx.post(
    'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=e2e',
    { data: { ...USERS[role], returnSecureToken: true } },
  )
  expect(res.ok()).toBe(true)
  const { idToken } = (await res.json()) as { idToken: string }
  await ctx.dispose()
  return idToken
}

export interface TestProduct {
  id: string
  slug: string
  title: Record<Lang, string>
  stock: number
  priceAfter: number
  ratingCount: number
}
export interface TestOrder {
  id: string
  publicCode: string
  status: string
  lang: Lang
  subtotal: number
  deliveryFee: number
  total: number
  callAttempts: number
  attribution: { source: string } | null
  customer: { fullName: string; phone: string }
}

let serial = 0
/** Unique in the run, and across runs against a store that was not emptied. */
export const unique = () => `${Date.now().toString(36)}${(serial++).toString(36)}`
/** A different phone per order: the API refuses quick repeats of the same order. */
export const newPhone = () => `06${String(Date.now() + serial++).slice(-8)}`

export class AdminApi {
  readonly http: APIRequestContext
  readonly token: string

  constructor(http: APIRequestContext, token: string) {
    this.http = http
    this.token = token
  }

  async call<T>(method: string, path: string, data?: unknown): Promise<T> {
    const res = await this.http.fetch(`${API}${path}`, {
      method,
      data,
      headers: { Authorization: `Bearer ${this.token}` },
    })
    expect(res.ok(), `${method} ${path}: ${res.status()} ${await res.text()}`).toBe(true)
    return (res.status() === 204 ? undefined : await res.json()) as T
  }

  createProduct(over: Json = {}): Promise<TestProduct> {
    const id = unique()
    return this.call('POST', '/admin/products', {
      slug: `e2e-${id}`,
      title: { fr: `Sac ${id}`, en: `Bag ${id}`, ar: `حقيبة ${id}` },
      description: { fr: 'Un sac en cuir.', en: 'A leather bag.', ar: 'حقيبة جلدية.' },
      categoryId: 'fashion',
      images: ['https://res.cloudinary.com/e2e/image/upload/bag.jpg'],
      priceBefore: 250,
      priceAfter: 200,
      stock: 10,
      ...over,
    })
  }
  product = (id: string) => this.call<TestProduct>('GET', `/admin/products/${id}`)
  setStock = (id: string, stock: number) => this.call('PATCH', `/admin/products/${id}`, { stock })
  async orders(search: string): Promise<TestOrder[]> {
    const page = await this.call<{ items: TestOrder[] }>(
      'GET',
      `/admin/orders?search=${encodeURIComponent(search)}`,
    )
    return page.items
  }
}

export function orderBody(productId: string, over: Json = {}): Json {
  return {
    items: [{ productId, qty: 1, variant: null }],
    customer: {
      fullName: 'Amina Tazi',
      phone: newPhone(),
      city: 'Rabat',
      address: '12 Rue Atlas, Agdal',
      notes: '',
    },
    lang: 'fr',
    website: '',
    ...over,
  }
}

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

export const test = base.extend<
  { noInternet: void; openIn: (lang: Lang, consent?: 'none' | 'rejected') => Promise<void> },
  { admin: AdminApi; customerToken: string }
>({
  admin: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, provide) => {
      const http = await request.newContext()
      await provide(new AdminApi(http, await signIn('admin')))
      await http.dispose()
    },
    { scope: 'worker' },
  ],
  customerToken: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, provide) => provide(await signIn('customer')),
    { scope: 'worker' },
  ],
  /** No test ever reaches the internet: Cloudinary is answered here. */
  noInternet: [
    async ({ context }, provide) => {
      await context.route(
        (url) => url.hostname !== '127.0.0.1',
        (route) => {
          const url = new URL(route.request().url())
          if (url.hostname === 'res.cloudinary.com')
            return route.fulfill({ contentType: 'image/png', body: PIXEL })
          if (url.hostname === 'api.cloudinary.com')
            return route.fulfill({
              headers: { 'access-control-allow-origin': '*' },
              json: { secure_url: 'https://res.cloudinary.com/e2e/image/upload/uploaded.png' },
            })
          return route.abort()
        },
      )
      await provide()
    },
    { auto: true },
  ],
  /** Sets the language and, unless `none`, an "essential only" cookie choice. */
  openIn: async ({ page }, provide) => {
    await provide(async (lang, consent = 'rejected') => {
      await page.addInitScript(
        ([l, c]) => {
          if (sessionStorage.getItem('e2e')) return
          sessionStorage.setItem('e2e', '1')
          localStorage.setItem('nn-lang', l!)
          if (c === 'rejected')
            localStorage.setItem(
              'nn-consent-v1',
              JSON.stringify({ analytics: false, functional: false, at: '2026-01-01' }),
            )
        },
        [lang, consent],
      )
    })
  },
})

export async function buyNow(page: Page, lang: Lang, product: TestProduct) {
  await page.goto(`/product/${product.slug}`)
  await page.getByRole('button', { name: text(lang, 'product.buyNow'), exact: true }).click()
  await expect(page.getByTestId('checkout-form')).toBeVisible()
}

export async function fillCheckout(page: Page, lang: Lang, phone: string) {
  const field = (key: string) => page.getByLabel(text(lang, `checkout.${key}`), { exact: true })
  await field('fullName').fill('Amina Tazi')
  await field('phone').fill(phone)
  await field('city').selectOption('Rabat')
  await field('address').fill('12 Rue Atlas, Agdal')
}

/** The code shown on the confirmation page. */
export async function placedCode(page: Page): Promise<string> {
  await page.waitForURL(/\/order\/success\/NN-/)
  return new URL(page.url()).pathname.split('/').pop()!
}

export async function adminLogin(page: Page, role: 'admin' | 'customer' = 'admin', to = '/admin') {
  await page.goto(to)
  await page.locator('input[name=email]').fill(USERS[role].email)
  await page.locator('input[name=password]').fill(USERS[role].password)
  await page.locator('button[type=submit]').click()
  await expect(page.locator('input[name=password]')).toHaveCount(0)
}

export async function expectNoSidewaysScroll(page: Page) {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(extra, `${page.url()} is wider than the screen`).toBeLessThanOrEqual(0)
}

export const button = (scope: Page | Locator, lang: Lang, key: string) =>
  scope.getByRole('button', { name: text(lang, key), exact: true })
