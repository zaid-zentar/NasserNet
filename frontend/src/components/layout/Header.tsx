import { AnimatePresence, m, useReducedMotion } from 'framer-motion'
import {
  ChevronDown,
  LayoutGrid,
  Menu,
  MessageCircle,
  PackageSearch,
  Heart,
  ShoppingBag,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, useLocation } from 'react-router-dom'

import { IconButton } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { Img } from '@/components/ui/Img'
import { Price } from '@/components/ui/Price'
import { useCategories, useProducts, useSettings } from '@/hooks/queries'
import { useLang } from '@/hooks/useLang'
import { formatPrice, pick } from '@/lib/formatters'
import { cn } from '@/lib/utils'
import { whatsappLink } from '@/lib/whatsapp'
import { useCartCount, useCartSubtotal } from '@/store/cartStore'
import { wishlist } from '@/store/listStore'
import { ui } from '@/store/uiStore'

import { LanguageSwitcher } from './LanguageSwitcher'
import { Logo } from './Logo'
import { SearchBar } from './SearchBar'

export function AnnouncementBar() {
  const { t } = useTranslation()
  const lang = useLang()
  const { data: settings } = useSettings()
  const messages = pick(settings?.announcementBanner, lang)
    .split('·')
    .map((s) => s.trim())
    .filter(Boolean)
  const [index, setIndex] = useState(0)
  const reduce = useReducedMotion()

  useEffect(() => {
    if (messages.length < 2 || reduce) return
    const id = setInterval(() => setIndex((i) => (i + 1) % messages.length), 4500)
    return () => clearInterval(id)
  }, [messages.length, reduce])

  return (
    <div className="border-b border-line bg-paper-2 text-ink-2">
      <Container className="flex h-9 items-center justify-between gap-4 text-caption sm:text-sm">
        <div className="relative h-5 min-w-0 flex-1 overflow-hidden md:flex-none" aria-live="off">
          {messages.length === 0 ? (
            <span>{t('trust.cod.text')}</span>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <m.p
                key={index}
                initial={{ y: 12, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -12, opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="truncate text-center md:text-start"
              >
                {messages[index % messages.length]}
              </m.p>
            </AnimatePresence>
          )}
        </div>
        <nav aria-label={t('common.help')} className="hidden items-center gap-1 md:flex">
          <Link
            to="/track"
            className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-ink-2 transition-colors hover:bg-paper-3 hover:text-ink"
          >
            <PackageSearch className="size-4" aria-hidden />
            {t('common.trackOrder')}
          </Link>
          <a
            href={whatsappLink(settings?.whatsappNumber)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-ink-2 transition-colors hover:bg-paper-3 hover:text-ink"
          >
            <MessageCircle className="size-4" aria-hidden />
            {t('common.whatsapp')}
          </a>
          <LanguageSwitcher />
        </nav>
      </Container>
    </div>
  )
}

function WishlistLink() {
  const { t } = useTranslation()
  const count = wishlist.useCount()
  return (
    <Link
      to="/wishlist"
      aria-label={`${t('wishlist.title')}, ${t('wishlist.count', { count })}`}
      className="relative inline-grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-paper-2"
    >
      <Heart className="size-6" strokeWidth={1.5} aria-hidden />
      {count > 0 && (
        <span className="tabular absolute end-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[0.7rem] font-semibold text-paper ring-2 ring-paper">
          {count}
        </span>
      )}
    </Link>
  )
}

function CartButton() {
  const { t } = useTranslation()
  const lang = useLang()
  const count = useCartCount()
  const subtotal = useCartSubtotal()
  const reduce = useReducedMotion()
  return (
    <button
      type="button"
      onClick={() => ui.open('cart')}
      aria-label={`${t('common.cart')}, ${t('cart.count', { count })}`}
      className="relative inline-flex h-11 items-center gap-2.5 rounded-full ps-2.5 pe-2.5 text-ink transition-colors hover:bg-paper-2 active:scale-95 lg:pe-4"
    >
      <span className="relative">
        <ShoppingBag className="size-6" strokeWidth={1.5} aria-hidden />
        <AnimatePresence initial={false}>
          {count > 0 && (
            <m.span
              key={count}
              initial={reduce ? false : { scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 500, damping: 18 }}
              className="tabular absolute -end-2 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[0.7rem] font-semibold text-paper ring-2 ring-paper"
            >
              {count}
            </m.span>
          )}
        </AnimatePresence>
      </span>
      <span className="hidden flex-col items-start leading-tight lg:flex">
        <span className="text-caption text-muted">{t('common.cart')}</span>
        <span className="tabular text-sm font-medium">{formatPrice(subtotal, lang)}</span>
      </span>
    </button>
  )
}

function MegaMenu() {
  const { t } = useTranslation()
  const lang = useLang()
  const { data: categories } = useCategories()
  const [open, setOpen] = useState(false)
  const [activeSlug, setActiveSlug] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const location = useLocation()
  const reduce = useReducedMotion()

  const active = categories?.find((c) => c.slug === activeSlug) ?? categories?.[0]
  const { data: preview } = useProducts({
    category: active?.slug,
    sort: 'best_selling',
    pageSize: 3,
  })

  const routeKey = location.pathname + location.search
  const [lastRoute, setLastRoute] = useState(routeKey)
  if (lastRoute !== routeKey) {
    setLastRoute(routeKey)
    setOpen(false)
  }
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onDown = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [open])

  const enter = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setOpen(true), 120)
  }
  const leave = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setOpen(false), 180)
  }

  return (
    <div ref={root} className="static" onMouseEnter={enter} onMouseLeave={leave}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mega-menu"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong px-4 text-sm font-medium text-ink transition-colors hover:border-ink hover:bg-surface"
      >
        <LayoutGrid className="size-4" aria-hidden />
        {t('common.allCategories')}
        <ChevronDown
          className={cn('size-4 transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      <AnimatePresence>
        {open && categories && (
          <m.div
            id="mega-menu"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="absolute inset-x-0 top-full z-40 border-t border-line bg-surface shadow-drawer"
          >
            <Container className="grid grid-cols-[18rem_1fr] gap-10 py-8">
              <ul className="flex flex-col gap-0.5 border-e border-line pe-4">
                {categories.map((c) => (
                  <li key={c.id}>
                    <Link
                      to={`/category/${c.slug}`}
                      onMouseEnter={() => setActiveSlug(c.slug)}
                      onFocus={() => setActiveSlug(c.slug)}
                      className={cn(
                        'flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm transition-colors',
                        active?.id === c.id ? 'bg-paper-2 text-ink' : 'text-ink-2 hover:bg-paper',
                      )}
                    >
                      <Img
                        src={c.image}
                        alt=""
                        sizes="40px"
                        wrapperClassName="photo size-10 shrink-0 rounded-lg"
                      />
                      {pick(c.name, lang)}
                    </Link>
                  </li>
                ))}
              </ul>
              {active && (
                <div>
                  <div className="mb-4 flex items-baseline justify-between">
                    <p className="font-display text-h2">{pick(active.name, lang)}</p>
                    <Link to={`/category/${active.slug}`} className="text-link text-sm">
                      {t('common.viewAll')}
                    </Link>
                  </div>
                  <ul className="grid grid-cols-3 gap-4">
                    {(preview?.items ?? []).map((p) => (
                      <li key={p.id}>
                        <Link to={`/product/${p.slug}`} className="group block">
                          <Img
                            src={p.images[0]!}
                            alt={pick(p.title, lang)}
                            sizes="220px"
                            wrapperClassName="aspect-[4/5] rounded-2xl bg-paper-2"
                            className="transition-transform duration-[600ms] ease-[var(--ease-out-soft)] group-hover:scale-[1.03]"
                          />
                          <p className="mt-3 line-clamp-1 text-sm text-ink">
                            {pick(p.title, lang)}
                          </p>
                          <Price value={p.priceAfter} before={p.priceBefore} size="sm" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Container>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function CategoryNav() {
  const { t } = useTranslation()
  const lang = useLang()
  const { data: categories } = useCategories()
  const link = ({ isActive }: { isActive: boolean }) =>
    cn(
      'inline-flex h-10 shrink-0 items-center rounded-full px-3 text-sm text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink',
      isActive && 'bg-paper-2 text-ink',
    )
  return (
    <nav aria-label={t('common.categories')} className="relative hidden lg:block">
      <Container className="flex items-center gap-1 pb-3">
        <MegaMenu />
        <div className="ms-2 flex min-w-0 items-center gap-0.5 overflow-hidden">
          <NavLink
            to="/shop?sale=1"
            className="inline-flex h-10 shrink-0 items-center rounded-full px-3 text-sm font-medium text-sale-600 transition-colors hover:bg-sale-50"
          >
            {t('common.deals')}
          </NavLink>
          {categories?.map((c) => (
            <NavLink key={c.id} to={`/category/${c.slug}`} className={link}>
              {pick(c.name, lang)}
            </NavLink>
          ))}
        </div>
      </Container>
    </nav>
  )
}

export function Header() {
  const { t } = useTranslation()
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper">
      <Container className="flex flex-wrap items-center gap-x-2 gap-y-3 py-3 sm:gap-x-4 lg:flex-nowrap lg:py-4">
        <IconButton
          label={t('common.menu')}
          onClick={() => ui.open('categories')}
          className="-ms-2 lg:hidden"
        >
          <Menu className="size-6" strokeWidth={1.5} aria-hidden />
        </IconButton>
        <Logo />
        <SearchBar className="order-last w-full lg:order-none lg:mx-auto lg:max-w-xl lg:flex-1" />
        <div className="ms-auto flex items-center gap-1">
          <LanguageSwitcher className="hidden sm:block md:hidden" />
          <WishlistLink />
          <CartButton />
        </div>
      </Container>
      <CategoryNav />
    </header>
  )
}
