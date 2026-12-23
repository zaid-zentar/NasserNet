import {
  adminLogin,
  API,
  button,
  expect,
  newPhone,
  orderBody,
  test,
  text,
  unique,
  USERS,
} from './fixtures'

test.describe('sign-in', () => {
  test('a wrong password is refused', async ({ page, openIn }) => {
    await openIn('fr')
    await page.goto('/admin/orders')
    await expect(page).toHaveURL(/\/admin\/login$/)
    await page.locator('input[name=email]').fill(USERS.admin.email)
    await page.locator('input[name=password]').fill('wrong-password')
    await page.locator('button[type=submit]').click()
    await expect(page.getByRole('alert')).toHaveText(text('fr', 'admin.login.error'))
  })

  test('an account without the admin claim sees no data', async ({ page, openIn }) => {
    await openIn('fr')
    const adminCalls: string[] = []
    page.on('request', (r) => {
      if (r.url().includes('/api/v1/admin/')) adminCalls.push(r.url())
    })
    await adminLogin(page, 'customer', '/admin/orders')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      text('fr', 'admin.denied.title'),
    )
    expect(adminCalls).toEqual([])
  })

  test('an admin signs in, sees the dashboard and signs out', async ({ page, admin, openIn }) => {
    await openIn('fr')
    const product = await admin.createProduct({ stock: 0 })
    await adminLogin(page)
    await expect(page.getByTestId('recommendations')).toBeVisible()
    await expect(page.getByTestId('low-stock').getByRole('link').first()).toBeVisible()
    expect(product.stock).toBe(0)
    await button(page, 'fr', 'admin.logout').first().click()
    await expect(page).toHaveURL(/\/admin\/login$/)
  })
})

test('admin routes answer 401 without a token and 403 without the claim', async ({
  request,
  customerToken,
}) => {
  const routes: [string, string][] = [
    ['GET', '/admin/orders'],
    ['GET', '/admin/orders/summary?since=2026-01-01T00:00:00Z'],
    ['GET', '/admin/orders/export.csv'],
    ['PATCH', '/admin/orders/x'],
    ['POST', '/admin/orders/x/calls'],
    ['GET', '/admin/products'],
    ['POST', '/admin/products'],
    ['PATCH', '/admin/products/x'],
    ['DELETE', '/admin/products/x'],
    ['POST', '/admin/categories'],
    ['DELETE', '/admin/categories/x'],
    ['GET', '/admin/reviews'],
    ['PATCH', '/admin/reviews/x'],
    ['GET', '/admin/settings'],
    ['PUT', '/admin/settings'],
    ['GET', '/admin/dashboard'],
    ['GET', '/admin/blacklist'],
    ['POST', '/admin/blacklist'],
    ['POST', '/admin/uploads/sign'],
  ]
  for (const [method, path] of routes) {
    const url = `${API}${path}`
    const anonymous = await request.fetch(url, { method })
    expect(anonymous.status(), `${method} ${path} without a token`).toBe(401)
    const forged = await request.fetch(url, { method, headers: { Authorization: 'Bearer x.y.z' } })
    expect(forged.status(), `${method} ${path} with a forged token`).toBe(401)
    const customer = await request.fetch(url, {
      method,
      headers: { Authorization: `Bearer ${customerToken}` },
    })
    expect(customer.status(), `${method} ${path} as a customer`).toBe(403)
  }
})

test('an admin handles an order from the bell to the delivery', async ({
  page,
  admin,
  request,
  openIn,
}) => {
  await openIn('fr')
  const product = await admin.createProduct()
  await adminLogin(page, 'admin', '/admin/calls')
  await expect(page.getByTestId('notification-bell')).toBeVisible()

  // A new order arrives while the page is open: the 15 s poll shows it.
  const phone = newPhone()
  const body = orderBody(product.id)
  ;(body.customer as Record<string, string>).phone = phone
  const res = await request.post(`${API}/orders`, { data: body })
  const { publicCode } = (await res.json()) as { publicCode: string }
  await expect(page.getByTestId('notification-count')).toBeVisible({ timeout: 25_000 })

  const card = page.locator('li').filter({ hasText: publicCode }).filter({ hasText: 'Amina' })
  await button(card, 'fr', 'admin.calls.noAnswer').click()
  await button(card, 'fr', 'common.save').click()
  await expect
    .poll(async () => (await admin.orders(publicCode))[0])
    .toMatchObject({
      status: 'no_answer',
      callAttempts: 1,
    })

  await page.goto('/admin/orders')
  await page.getByPlaceholder(text('fr', 'admin.orders.search')).fill(publicCode)
  await page.getByTestId('order-row').filter({ hasText: publicCode }).click()
  for (const status of ['confirmed', 'shipped', 'delivered']) {
    await page.locator('select[name=status]').selectOption(status)
    await button(page, 'fr', 'common.save').click()
    await expect.poll(async () => (await admin.orders(publicCode))[0]!.status).toBe(status)
    if (status !== 'delivered')
      await page.getByTestId('order-row').filter({ hasText: publicCode }).click()
  }

  const download = page.waitForEvent('download')
  await button(page, 'fr', 'admin.orders.export').click()
  const csv = await (await download).createReadStream()
  let content = ''
  for await (const chunk of csv) content += String(chunk)
  expect(content).toContain(publicCode)
})

test('a cancelled order gives its stock back once', async ({ admin, request }) => {
  const product = await admin.createProduct()
  const res = await request.post(`${API}/orders`, { data: orderBody(product.id) })
  const { publicCode } = (await res.json()) as { publicCode: string }
  const [order] = await admin.orders(publicCode)
  expect((await admin.product(product.id)).stock).toBe(9)
  await admin.call('PATCH', `/admin/orders/${order!.id}`, { status: 'cancelled' })
  expect((await admin.product(product.id)).stock).toBe(10)
  await request.fetch(`${API}/admin/orders/${order!.id}`, {
    method: 'PATCH',
    data: { status: 'cancelled' },
    headers: { Authorization: `Bearer ${admin.token}` },
  })
  expect((await admin.product(product.id)).stock).toBe(10)
})

test('a number is blacklisted, refused twice, then removed', async ({ page, openIn }) => {
  await openIn('fr')
  const phone = newPhone()
  await adminLogin(page, 'admin', '/admin/blacklist')
  const add = async () => {
    await page.getByLabel(text('fr', 'checkout.phone'), { exact: true }).fill(phone)
    await page.locator('form').getByRole('button').click()
  }
  await add()
  const row = page.locator('li').filter({ hasText: phone.slice(1) })
  await expect(row).toBeVisible()
  await add()
  await expect(page.getByText(text('fr', 'admin.blacklist.exists'))).toBeVisible()
  await button(row, 'fr', 'admin.blacklist.remove').click()
  await expect(row).toHaveCount(0)
})

test('a product is created with a photo, edited and deleted', async ({ page, admin, openIn }) => {
  await openIn('fr')
  const name = `Lampe ${unique()}`
  await adminLogin(page, 'admin', '/admin/products/new')

  await button(page, 'fr', 'common.save').first().click()
  await expect(page.getByText(text('fr', 'admin.form.errors.required')).first()).toBeVisible()

  const field = (key: string) => page.getByLabel(text('fr', `admin.form.${key}`), { exact: true })
  for (const lang of ['fr', 'ar', 'en'] as const) {
    await page.getByRole('tab', { name: text('fr', `lang.${lang}`) }).click()
    const title = `${text('fr', 'admin.form.titleField')} (${lang.toUpperCase()})`
    await page.getByLabel(title).fill(name)
  }
  await page.getByRole('tab', { name: text('fr', 'lang.fr') }).click()
  await page.getByLabel(`${text('fr', 'admin.form.descriptionField')} (FR)`).fill('Une lampe.')
  await field('priceBefore').fill('300')
  await field('priceAfter').fill('240')
  await field('stock').fill('7')
  await field('category').selectOption('home')
  await page.getByTestId('image-input').setInputFiles({
    name: 'lampe.png',
    mimeType: 'image/png',
    buffer: Buffer.from('png'),
  })
  await expect(page.getByTestId('product-image')).toHaveCount(1)
  await button(page, 'fr', 'common.save').first().click()
  await expect(page).toHaveURL(/\/admin\/products$/)

  const find = async () => {
    const page_ = await admin.call<{ items: { id: string; title: { fr: string } }[] }>(
      'GET',
      '/admin/products?limit=100',
    )
    return page_.items.find((p) => p.title.fr === name)
  }
  const { id } = (await find())!
  expect(await admin.product(id)).toMatchObject({
    priceAfter: 240,
    stock: 7,
    images: ['https://res.cloudinary.com/e2e/image/upload/uploaded.png'],
  })

  // Three pieces are sold while the edit form is open: saving a new price
  // must not put the old stock back.
  await page.goto(`/admin/products/${id}`)
  await expect(field('stock')).toHaveValue('7')
  await admin.setStock(id, 4)
  await field('priceAfter').fill('199')
  await button(page, 'fr', 'common.save').first().click()
  await expect(page).toHaveURL(/\/admin\/products$/)
  expect(await admin.product(id)).toMatchObject({ priceAfter: 199, stock: 4 })

  await page.getByPlaceholder(text('fr', 'admin.products.search')).fill(name)
  await page.getByRole('button', { name: `${text('fr', 'common.delete')} ${name}` }).click()
  await button(page.getByRole('dialog'), 'fr', 'common.delete').click()
  await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0)
  expect(await find()).toBeUndefined()
})

test('a review waits for approval before anyone sees it', async ({ page, admin, openIn }) => {
  await openIn('fr')
  const product = await admin.createProduct()
  const comment = `Très beau sac ${unique()} <script>alert(1)</script>`
  const visible = comment.split(' <')[0]!
  const openReviews = async () => {
    await page.goto(`/product/${product.slug}`)
    await page.getByRole('tab', { name: text('fr', 'product.reviewsTab') }).click()
  }
  await openReviews()
  const form = page.getByTestId('review-form')
  if (!(await form.isVisible())) await button(page, 'fr', 'reviewForm.title').click()
  await form.getByRole('radio').nth(4).check({ force: true })
  await form.getByLabel(text('fr', 'reviewForm.name'), { exact: true }).fill('Salma')
  await form.getByLabel(text('fr', 'reviewForm.comment'), { exact: true }).fill(comment)
  await form.getByRole('button', { name: text('fr', 'reviewForm.submit') }).click()
  await expect(page.getByText(text('fr', 'reviewForm.thanks'))).toBeVisible()

  await openReviews()
  await expect(page.getByText(visible)).toHaveCount(0)

  await adminLogin(page, 'admin', '/admin/reviews')
  const row = page.locator('li').filter({ hasText: visible })
  await button(row, 'fr', 'admin.reviews.approve').click()
  await expect.poll(async () => (await admin.product(product.id)).ratingCount).toBe(1)

  await openReviews()
  await expect(page.getByText(visible)).toBeVisible()
})

test('a phone photo is made smaller, loses its location, and blocks saving until sent', async ({
  page,
  admin,
  openIn,
}) => {
  await openIn('fr')
  const product = await admin.createProduct()
  await adminLogin(page, 'admin', `/admin/products/${product.id}`)
  await expect(page.getByTestId('product-image')).toHaveCount(1)

  // A 4000 x 3000 photo with hidden data (EXIF) such as phones write.
  const photo = Buffer.from(
    await page.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 4000
      canvas.height = 3000
      const c = canvas.getContext('2d')!
      for (let i = 0; i < 4000; i++) {
        c.fillStyle = `hsl(${(i * 47) % 360} 70% 50%)`
        c.fillRect((i * 131) % 4000, (i * 71) % 3000, 90, 60)
      }
      return canvas.toDataURL('image/jpeg', 0.95).split(',')[1]!
    }),
    'base64',
  )
  const secret = Buffer.from('Exif\0\0GPS-33.5731-7.5898')
  const size = Buffer.from([(secret.length + 2) >> 8, (secret.length + 2) & 255])
  const withLocation = Buffer.concat([
    photo.subarray(0, 2),
    Buffer.from([0xff, 0xe1]),
    size,
    secret,
    photo.subarray(2),
  ])

  let release = () => {}
  const held = new Promise<void>((done) => (release = done))
  let sent: Buffer = Buffer.alloc(0)
  await page.route('https://api.cloudinary.com/**', async (route) => {
    sent = route.request().postDataBuffer() ?? sent
    await held
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { secure_url: 'https://res.cloudinary.com/e2e/image/upload/phone.jpg' },
    })
  })
  await page.getByTestId('image-input').setInputFiles({
    name: 'IMG_1.jpg',
    mimeType: 'image/jpeg',
    buffer: withLocation,
  })
  const save = button(page, 'fr', 'common.save').first()
  await expect.poll(() => sent.length).toBeGreaterThan(0)
  await page.getByLabel(text('fr', 'admin.form.stock'), { exact: true }).fill('9')
  await expect(save).toBeDisabled()
  expect(sent.length).toBeLessThan(withLocation.length / 2)
  expect(sent.includes('GPS-33.5731')).toBe(false)

  release()
  await expect(page.getByTestId('product-image')).toHaveCount(2)
  await save.click()
  await expect(page).toHaveURL(/\/admin\/products$/)
  expect(await admin.product(product.id)).toMatchObject({
    stock: 9,
    images: [
      'https://res.cloudinary.com/e2e/image/upload/bag.jpg',
      'https://res.cloudinary.com/e2e/image/upload/phone.jpg',
    ],
  })
})

test('a category is created with an uploaded picture', async ({ page, admin, openIn }) => {
  await openIn('fr')
  await adminLogin(page, 'admin', '/admin/categories')
  await button(page, 'fr', 'admin.categories.new').click()
  const sheet = page.getByRole('dialog')
  const name = `Jeux ${unique()}`
  for (const lang of ['FR', 'AR', 'EN'])
    await sheet.getByLabel(`${text('fr', 'admin.categories.name')} (${lang})`).fill(name)
  await page.getByTestId('single-image-input').setInputFiles({
    name: 'jeux.png',
    mimeType: 'image/png',
    buffer: Buffer.from('png'),
  })
  await expect(sheet.getByLabel(text('fr', 'admin.categories.image'))).toHaveValue(/uploaded\.png$/)
  await button(sheet, 'fr', 'common.save').click()
  await expect(page.getByText(name)).toBeVisible()

  const all = await admin.call<{ id: string; name: { fr: string } }[]>('GET', '/admin/categories')
  await admin.call('DELETE', `/admin/categories/${all.find((c) => c.name.fr === name)!.id}`)
})

test('the seller details saved in the settings appear on the legal pages', async ({
  page,
  openIn,
}) => {
  await openIn('fr')
  await page.goto('/terms')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByTestId('seller')).toHaveCount(0)

  await adminLogin(page, 'admin', '/admin/settings')
  await page.getByLabel(text('fr', 'business.legalName'), { exact: true }).fill('Boutique Essai')
  await page.getByLabel(text('fr', 'business.ice'), { exact: true }).fill('001234567000089')
  await button(page, 'fr', 'common.save').click()
  await expect(page.getByText(text('fr', 'admin.settings.saved'))).toBeVisible()

  await page.goto('/terms')
  await expect(page.getByTestId('seller')).toContainText('Boutique Essai')
  await expect(page.getByTestId('seller')).toContainText('001234567000089')
})
