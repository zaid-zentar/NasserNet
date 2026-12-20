import { ChevronRight, Flame, Info, MessageCircle, PackageSearch, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Img } from '@/components/ui/Img'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { useCategories, useSettings } from '@/hooks/queries'
import { useLang } from '@/hooks/useLang'
import { pick } from '@/lib/formatters'
import { ui, usePanel } from '@/store/uiStore'

import { whatsappLink } from '@/lib/whatsapp'
import { LanguageSwitcher } from './LanguageSwitcher'
import { Logo } from './Logo'

export function CategoryDrawer() {
  const { t } = useTranslation()
  const lang = useLang()
  const open = usePanel() === 'categories'
  const { data: categories, isLoading } = useCategories()
  const { data: settings } = useSettings()
  const close = ui.close

  const quick = [
    { to: '/shop?sale=1', label: t('common.deals'), icon: Flame, tone: 'text-sale-600' },
    {
      to: '/shop?sort=newest',
      label: t('common.newArrivals'),
      icon: Sparkles,
      tone: 'text-brand-600',
    },
  ]

  return (
    <Sheet open={open} onClose={close} side="start" title={<Logo />}>
      <div className="flex flex-col gap-6 p-5">
        <div className="grid grid-cols-2 gap-2">
          {quick.map(({ to, label, icon: Icon, tone }) => (
            <Link
              key={to}
              to={to}
              onClick={close}
              className="flex items-center gap-2 rounded-2xl bg-mist px-3 py-3 text-sm font-semibold hover:bg-line"
            >
              <Icon className={`size-5 ${tone}`} aria-hidden />
              {label}
            </Link>
          ))}
        </div>
        <section aria-labelledby="drawer-cats">
          <h3 id="drawer-cats" className="mb-2 text-sm font-semibold text-muted">
            {t('common.categories')}
          </h3>
          <ul className="flex flex-col">
            {isLoading &&
              Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="flex items-center gap-3 py-2">
                  <Skeleton className="size-11 rounded-xl" />
                  <Skeleton className="h-4 w-32" />
                </li>
              ))}
            {categories?.map((c) => (
              <li key={c.id}>
                <Link
                  to={`/category/${c.slug}`}
                  onClick={close}
                  className="flex items-center gap-3 rounded-xl py-2 pe-1 hover:bg-mist"
                >
                  <Img
                    src={c.image}
                    alt=""
                    sizes="44px"
                    fit="contain"
                    wrapperClassName="size-11 shrink-0 rounded-xl bg-brand-50 p-1.5"
                  />
                  <span className="flex-1 font-medium">{pick(c.name, lang)}</span>
                  <ChevronRight className="size-4 text-subtle flip-rtl" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <nav aria-label={t('common.help')} className="flex flex-col border-t border-line pt-4">
          <Link
            to="/track"
            onClick={close}
            className="flex items-center gap-3 rounded-xl py-2.5 font-medium hover:bg-mist"
          >
            <PackageSearch className="size-5 text-muted" aria-hidden />
            {t('common.trackOrder')}
          </Link>
          <a
            href={whatsappLink(settings?.whatsappNumber)}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-3 rounded-xl py-2.5 font-medium hover:bg-mist"
          >
            <MessageCircle className="size-5 text-mint-600" aria-hidden />
            {t('common.chatOnWhatsapp')}
          </a>
          <Link
            to="/about"
            onClick={close}
            className="flex items-center gap-3 rounded-xl py-2.5 font-medium hover:bg-mist"
          >
            <Info className="size-5 text-muted" aria-hidden />
            {t('footer.about')}
          </Link>
        </nav>
        <div className="flex items-center justify-between border-t border-line pt-4">
          <span className="text-sm font-semibold text-muted">{t('common.language')}</span>
          <LanguageSwitcher />
        </div>
      </div>
    </Sheet>
  )
}
