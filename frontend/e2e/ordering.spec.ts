import {
  API,
  buyNow,
  expect,
  fillCheckout,
  newPhone,
  orderBody,
  placedCode,
  test,
  text,
  type Lang,
} from './fixtures'

for (const lang of ['ar', 'fr', 'en'] as Lang[]) {
  test(`a shopper orders and tracks the parcel in ${lang}`, async ({ page, admin, openIn }) => {
    await openIn(lang)
    const product = await admin.createProduct()
    const phone = newPhone()

    await page.goto(`/product/${product.slug}`)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(product.title[lang])

    await buyNow(page, lang, product)
    if (lang === 'ar') {
      // Really mirrored, not only labelled: the summary sits left of the form.
      const form = await page
        .getByLabel(text(lang, 'checkout.fullName'), { exact: true })
        .boundingBox()
      const submit = await page.getByTestId('place-order').boundingBox()
      expect(submit!.x).toBeLessThan(form!.x)
    }
    await fillCheckout(page, lang, phone)
    await page.getByTestId('place-order').click()
    const code = await placedCode(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(text(lang, 'success.title'))

    const [order] = await admin.orders(code)
    expect(order).toMatchObject({ lang, status: 'new', subtotal: 200, deliveryFee: 35, total: 235 })
    expect((await admin.product(product.id)).stock).toBe(9)

    await page.goto(`/track?code=${code}`)
    await page.getByLabel(text(lang, 'track.phone'), { exact: true }).fill(phone)
    await page.getByRole('button', { name: text(lang, 'track.submit') }).click()
    await expect(page.getByText(code, { exact: true })).toBeVisible()
    await expect(page.locator('main')).not.toContainText('Amina')
  })
}

test('tracking with the wrong phone finds nothing', async ({ page, admin, request, openIn }) => {
  await openIn('fr')
  const product = await admin.createProduct()
  const res = await request.post(`${API}/orders`, { data: orderBody(product.id) })
  const { publicCode } = (await res.json()) as { publicCode: string }
  await page.goto(`/track?code=${publicCode}`)
  await page.getByLabel(text('fr', 'track.phone'), { exact: true }).fill('0711111111')
  await page.getByRole('button', { name: text('fr', 'track.submit') }).click()
  await expect(page.getByRole('alert')).toHaveText(text('fr', 'track.notFound'))
})

test('invalid input is explained and never sent', async ({ page, admin, openIn }) => {
  await openIn('fr')
  let posts = 0
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/orders')) posts++
  })
  await buyNow(page, 'fr', await admin.createProduct())
  await page.getByTestId('place-order').click()
  for (const field of ['fullName', 'phone', 'city', 'address'])
    await expect(page.getByText(text('fr', `checkout.errors.${field}`))).toBeVisible()

  await fillCheckout(page, 'fr', '0512')
  await page.getByTestId('place-order').click()
  await expect(page.getByText(text('fr', 'checkout.errors.phone'))).toBeVisible()
  await expect(page.getByText(text('fr', 'checkout.errors.fullName'))).toHaveCount(0)
  expect(posts).toBe(0)
})

test('the API refuses invalid orders and markup is stored as plain text', async ({
  page,
  admin,
  request,
}) => {
  const product = await admin.createProduct()
  const valid = orderBody(product.id)
  const customer = valid.customer as Record<string, unknown>
  for (const bad of [
    { ...valid, customer: { ...customer, phone: '12345' } },
    { ...valid, customer: { ...customer, fullName: '' } },
    { ...valid, items: [] },
    { ...valid, items: [{ productId: product.id, qty: 0, variant: null }] },
    { ...valid, items: [{ productId: '../settings/store', qty: 1, variant: null }] },
    { ...valid, lang: 'xx' },
  ]) {
    const res = await request.post(`${API}/orders`, { data: bad })
    expect(res.status()).toBe(422)
    expect(await res.text()).not.toContain('Traceback')
  }
  const res = await request.post(`${API}/orders`, {
    data: { ...valid, customer: { ...customer, notes: '<img src=x onerror=alert(1)>Merci' } },
  })
  expect(res.status()).toBe(201)
  const { publicCode } = (await res.json()) as { publicCode: string }
  expect(JSON.stringify(await admin.orders(publicCode))).not.toContain('<img')
  expect(page.url()).toBe('about:blank')
})

test('a sold-out product cannot be ordered', async ({ page, admin, openIn }) => {
  await openIn('en')
  const product = await admin.createProduct({ stock: 0 })
  await page.goto(`/product/${product.slug}`)
  await expect(page.getByText(text('en', 'product.soldOut')).first()).toBeVisible()
  await expect(
    page.getByRole('button', { name: text('en', 'product.buyNow'), exact: true }),
  ).toBeDisabled()
})

test('stock that runs out during checkout stops the order', async ({ page, admin, openIn }) => {
  await openIn('ar')
  const product = await admin.createProduct({ stock: 1 })
  const phone = newPhone()
  await buyNow(page, 'ar', product)
  await fillCheckout(page, 'ar', phone)
  await admin.setStock(product.id, 0)
  await page.getByTestId('place-order').click()
  await expect(page.getByText(text('ar', 'errors.reason.out_of_stock'))).toBeVisible()
  expect(await admin.orders(phone)).toHaveLength(0)
  expect((await admin.product(product.id)).stock).toBe(0)
})

test('two shoppers cannot both buy the last piece', async ({ admin, request }) => {
  const product = await admin.createProduct({ stock: 1 })
  const statuses = await Promise.all(
    [1, 2, 3].map(async () =>
      (await request.post(`${API}/orders`, { data: orderBody(product.id) })).status(),
    ),
  )
  expect(statuses.sort()).toEqual([201, 409, 409])
  expect((await admin.product(product.id)).stock).toBe(0)
})

test('a double click places one order', async ({ page, admin, openIn }) => {
  await openIn('fr')
  const product = await admin.createProduct()
  const phone = newPhone()
  let posts = 0
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/orders')) posts++
  })
  await buyNow(page, 'fr', product)
  await fillCheckout(page, 'fr', phone)
  await page.getByTestId('place-order').dblclick()
  await placedCode(page)
  expect(posts).toBe(1)
  expect((await admin.product(product.id)).stock).toBe(9)
})

test('the same order sent twice at once is stored once', async ({ admin, request }) => {
  const product = await admin.createProduct()
  const body = orderBody(product.id)
  const statuses = await Promise.all(
    [1, 2].map(async () => (await request.post(`${API}/orders`, { data: body })).status()),
  )
  expect(statuses.sort()).toEqual([201, 409])
  expect((await admin.product(product.id)).stock).toBe(9)
})

test('a tampered price changes nothing', async ({ page, admin, request, openIn }) => {
  await openIn('fr')
  const product = await admin.createProduct()
  await buyNow(page, 'fr', product)
  await page.evaluate(() => {
    const lines = JSON.parse(localStorage.getItem('nn-cart-v1')!) as { price: number }[]
    lines.forEach((l) => (l.price = 1))
    localStorage.setItem('nn-cart-v1', JSON.stringify(lines))
  })
  await page.reload()
  await fillCheckout(page, 'fr', newPhone())
  await page.getByTestId('place-order').click()
  const [order] = await admin.orders(await placedCode(page))
  expect(order).toMatchObject({ subtotal: 200, total: 235 })

  // Amounts added to the request are dropped: the server prices the order itself.
  const res = await request.post(`${API}/orders`, {
    data: orderBody(product.id, {
      items: [{ productId: product.id, qty: 1, variant: null, price: 1, lineTotal: 1 }],
      subtotal: 1,
      deliveryFee: 0,
      total: 1,
    }),
  })
  expect(await res.json()).toMatchObject({ total: 235 })
})

test('a quantity offer is priced by the server', async ({ admin, request }) => {
  const product = await admin.createProduct({ quantityOffers: [{ qty: 2, price: 350 }] })
  const res = await request.post(`${API}/orders`, {
    data: orderBody(product.id, { items: [{ productId: product.id, qty: 3, variant: null }] }),
  })
  // 350 for two, 200 for the third, free delivery from 499.
  expect(await res.json()).toMatchObject({ total: 550 })
})

test('a bot that fills the hidden field gets no order', async ({ admin, request }) => {
  const product = await admin.createProduct()
  await request.post(`${API}/orders`, { data: orderBody(product.id, { website: 'http://spam' }) })
  expect((await admin.product(product.id)).stock).toBe(10)
})

test('the campaign page takes an order', async ({ page, admin, openIn }) => {
  await openIn('fr')
  const product = await admin.createProduct()
  await page.goto(`/lp/${product.slug}?utm_source=facebook`)
  await fillCheckout(page, 'fr', newPhone())
  await page
    .getByRole('button', { name: text('fr', 'landing.confirm') })
    .first()
    .click()
  const [order] = await admin.orders(await placedCode(page))
  expect(order!.total).toBe(235)
  // Analytics cookies were refused: the ad source stays out of the order.
  expect(order!.attribution).toBeNull()
})
