import {
  adminLogin,
  buyNow,
  expect,
  expectNoSidewaysScroll,
  fillCheckout,
  newPhone,
  placedCode,
  test,
  text,
  type Lang,
} from './fixtures'

test.describe('cookie consent', () => {
  test('nothing is measured before a choice or after a refusal', async ({
    page,
    admin,
    openIn,
  }) => {
    await openIn('fr', 'none')
    const events: string[] = []
    page.on('request', (r) => {
      if (r.url().endsWith('/events')) events.push(r.url())
    })
    const product = await admin.createProduct()
    await page.goto(`/product/${product.slug}?utm_source=facebook`)
    await expect(page.getByTestId('cookies-reject')).toBeVisible()
    await page.waitForTimeout(6_000) // one flush interval
    await page.getByTestId('cookies-reject').click()
    await page.goto('/shop')
    await page.waitForTimeout(6_000)
    expect(events).toEqual([])
    const keys = await page.evaluate(() => Object.keys(localStorage))
    expect(keys).not.toContain('nn-analytics-session')
    expect(keys).not.toContain('nn-attribution-v1')
  })

  test('after acceptance, anonymous events and the ad source are sent', async ({
    page,
    admin,
    openIn,
  }) => {
    await openIn('fr', 'none')
    const product = await admin.createProduct()
    const phone = newPhone()
    await page.goto('/?utm_source=facebook')
    await page.getByTestId('cookies-accept').click()
    const event = page.waitForRequest((r) => r.url().endsWith('/events'))
    await buyNow(page, 'fr', product)
    const body = (await event).postData() ?? ''
    expect(body).toContain(product.id)
    await fillCheckout(page, 'fr', phone)
    await page.getByTestId('place-order').click()
    const [order] = await admin.orders(await placedCode(page))
    expect(order!.attribution).toMatchObject({ source: 'facebook' })
    expect(body).not.toContain(phone.slice(1))
  })
})

test.describe('360 px wide phone', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true })

  for (const lang of ['ar', 'fr'] as Lang[]) {
    test(`every shop page fits and an order goes through in ${lang}`, async ({
      page,
      admin,
      openIn,
    }) => {
      await openIn(lang)
      const product = await admin.createProduct()
      for (const path of [
        '/',
        '/shop',
        '/cart',
        '/track',
        '/contact',
        `/product/${product.slug}`,
      ]) {
        await page.goto(path)
        await expect(page.getByRole('heading').first()).toBeVisible()
        await expectNoSidewaysScroll(page)
      }
      await buyNow(page, lang, product)
      await expectNoSidewaysScroll(page)
      await fillCheckout(page, lang, newPhone())
      await page.getByTestId('place-order').click()
      await placedCode(page)
      await expectNoSidewaysScroll(page)
    })
  }

  test.describe('admin', () => {
    test('the admin fits', async ({ page, openIn }) => {
      await openIn('ar')
      await adminLogin(page)
      for (const path of [
        '/admin',
        '/admin/orders',
        '/admin/calls',
        '/admin/products',
        '/admin/settings',
      ]) {
        await page.goto(path)
        await expect(page.locator('main')).toBeVisible()
        await page.waitForLoadState('networkidle')
        await expectNoSidewaysScroll(page)
      }
    })
  })
})

test.describe('production build', () => {
  test('works under its Content-Security-Policy', async ({ page, admin, openIn }) => {
    await openIn('fr')
    const problems: string[] = []
    page.on('console', (m) => {
      if (/Content.Security.Policy/i.test(m.text())) problems.push(m.text())
    })
    page.on('pageerror', (e) => problems.push(e.message))
    const product = await admin.createProduct()
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await buyNow(page, 'fr', product)
    await fillCheckout(page, 'fr', newPhone())
    await page.getByTestId('place-order').click()
    await placedCode(page)
    await page.goto('/admin/login')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      text('fr', 'admin.login.title'),
    )
    expect(problems).toEqual([])

    // An injected script does not run.
    await page.evaluate(() => {
      const s = document.createElement('script')
      s.textContent = 'window.injected = true'
      document.body.append(s)
    })
    expect(await page.evaluate(() => 'injected' in window)).toBe(false)
  })
})
