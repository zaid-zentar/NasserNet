import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { Suspense } from 'react'
import { beforeAll, describe, expect, it } from 'vitest'

import App from '@/App'
import i18n from '@/i18n'

describe('App', () => {
  // The page is a lazy chunk: compile it first, so the time limits below measure
  // rendering and not how busy the computer is.
  beforeAll(() => import('@/pages/shop/HomePage'), 60_000)

  it('renders the storefront home page with the hero and trust bar', async () => {
    await i18n.changeLanguage('en')
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Suspense fallback={null}>
          <App />
        </Suspense>
      </QueryClientProvider>,
    )
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: /good things, delivered across morocco/i },
        { timeout: 4000 },
      ),
    ).toBeTruthy()
    expect(screen.getAllByText('Cash on delivery').length).toBeGreaterThan(0)
    expect(document.documentElement.dir).toBe('ltr')
  })

  it('switches the document to RTL for Arabic', async () => {
    await i18n.changeLanguage('ar')
    expect(document.documentElement.lang).toBe('ar')
    expect(document.documentElement.dir).toBe('rtl')
    await i18n.changeLanguage('en')
  })
})
