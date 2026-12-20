import { Suspense, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Outlet, ScrollRestoration, useLocation } from 'react-router-dom'

import { CartDrawer } from '@/components/cart/CartDrawer'
import { CategoryDrawer } from '@/components/layout/CategoryDrawer'
import { CookieConsent } from '@/components/layout/CookieConsent'
import { Footer } from '@/components/layout/Footer'
import { AnnouncementBar, Header } from '@/components/layout/Header'
import { MobileNav } from '@/components/layout/MobileNav'
import { PageFallback } from '@/components/layout/PageFallback'
import { ui } from '@/store/uiStore'

export default function ShopLayout() {
  const { t } = useTranslation()
  const location = useLocation()
  // Close any open drawer when the route changes.
  useEffect(() => ui.close(), [location.pathname])

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-[70] rounded-full bg-ink px-4 py-2 font-semibold text-white focus:not-sr-only focus:fixed focus:start-3 focus:top-3"
      >
        {t('common.skip')}
      </a>
      <AnnouncementBar />
      <Header />
      <main id="main" tabIndex={-1} className="min-h-[75dvh] flex-1 outline-none">
        <Suspense fallback={<PageFallback />}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
      <MobileNav />
      <CartDrawer />
      <CategoryDrawer />
      <CookieConsent />
      <ScrollRestoration />
    </div>
  )
}
