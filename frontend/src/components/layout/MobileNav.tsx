import { Home, LayoutGrid, PackageSearch, Search, ShoppingBag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router-dom'

import { cn } from '@/lib/utils'
import { useCartCount } from '@/store/cartStore'
import { ui } from '@/store/uiStore'

/** Bottom tab bar on phones and small tablets. */
export function MobileNav() {
  const { t } = useTranslation()
  const count = useCartCount()
  const item =
    'flex flex-1 flex-col items-center justify-center gap-0.5 pt-1.5 pb-1 text-[0.7rem] font-medium leading-tight'
  const focusSearch = () => {
    const input = document.querySelector<HTMLInputElement>('header input[type="search"]')
    window.scrollTo({ top: 0, behavior: 'smooth' })
    input?.focus()
  }
  return (
    <nav
      aria-label={t('common.menu')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <div className="mx-auto flex h-16 max-w-xl">
        <NavLink
          to="/"
          end
          className={({ isActive }) => cn(item, isActive ? 'text-brand-700' : 'text-muted')}
        >
          <Home className="size-6" aria-hidden />
          {t('nav.home')}
        </NavLink>
        <button
          type="button"
          onClick={() => ui.open('categories')}
          className={cn(item, 'text-muted')}
        >
          <LayoutGrid className="size-6" aria-hidden />
          {t('nav.categories')}
        </button>
        <button type="button" onClick={focusSearch} className={cn(item, 'text-muted')}>
          <Search className="size-6" aria-hidden />
          {t('nav.search')}
        </button>
        <button type="button" onClick={() => ui.open('cart')} className={cn(item, 'text-muted')}>
          <span className="relative">
            <ShoppingBag className="size-6" aria-hidden />
            {count > 0 && (
              <span className="tabular absolute -end-2.5 -top-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-sale-600 px-1 text-[0.65rem] font-bold text-white">
                {count}
              </span>
            )}
          </span>
          {t('nav.cart')}
        </button>
        <NavLink
          to="/track"
          className={({ isActive }) => cn(item, isActive ? 'text-brand-700' : 'text-muted')}
        >
          <PackageSearch className="size-6" aria-hidden />
          {t('nav.track')}
        </NavLink>
      </div>
    </nav>
  )
}
