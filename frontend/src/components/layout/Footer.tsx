import { Banknote, MessageCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Container } from '@/components/ui/Container'
import { useCategories, useSettings } from '@/hooks/queries'
import { useLang } from '@/hooks/useLang'
import { USE_MOCK } from '@/lib/env'
import { pick } from '@/lib/formatters'
import { ui } from '@/store/uiStore'

import { whatsappLink } from '@/lib/whatsapp'
import { LanguageSwitcher } from './LanguageSwitcher'
import { Logo } from './Logo'

const social: {
  key: 'facebook' | 'instagram' | 'tiktok' | 'youtube'
  label: string
  path: string
}[] = [
  {
    key: 'facebook',
    label: 'Facebook',
    path: 'M14 8h3V4h-3c-2.8 0-4 1.8-4 4.4V10H7v4h3v8h4v-8h3l1-4h-4V8.6c0-.4.2-.6.6-.6Z',
  },
  {
    key: 'instagram',
    label: 'Instagram',
    path: 'M12 7.3a4.7 4.7 0 1 0 0 9.4 4.7 4.7 0 0 0 0-9.4Zm0 7.7a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm6-7.9a1.1 1.1 0 1 1-2.2 0 1.1 1.1 0 0 1 2.2 0ZM7.5 3h9A4.5 4.5 0 0 1 21 7.5v9a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5v-9A4.5 4.5 0 0 1 7.5 3Z',
  },
  {
    key: 'tiktok',
    label: 'TikTok',
    path: 'M16.5 3c.3 2.2 1.6 3.6 3.8 3.8v3.1a7 7 0 0 1-3.8-1.2v6.2A5.6 5.6 0 1 1 11 9.3v3.2a2.5 2.5 0 1 0 2.2 2.5V3h3.3Z',
  },
  {
    key: 'youtube',
    label: 'YouTube',
    path: 'M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2 27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.8 1.8c1.6.4 7.8.4 7.8.4s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8ZM10 15V9l5.2 3L10 15Z',
  },
]

export function Footer() {
  const { t } = useTranslation()
  const lang = useLang()
  const { data: categories } = useCategories()
  const { data: settings } = useSettings()
  const heading = 'mb-3 text-sm font-bold text-white'
  const link = 'inline-block py-1 text-sm text-white/70 transition-colors hover:text-white'

  return (
    <footer className="mt-16 bg-brand-950 pb-20 text-white lg:pb-0">
      <div className="border-b border-white/10">
        <Container className="flex flex-col items-start justify-between gap-4 py-8 sm:flex-row sm:items-center">
          <div>
            <p className="font-display text-h3 font-bold">{t('footer.newsletter')}</p>
            <p className="text-white/70">{t('footer.newsletterText')}</p>
          </div>
          <a
            href={whatsappLink(settings?.whatsappNumber)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-12 items-center gap-2 rounded-full bg-mint-600 px-6 font-semibold text-white hover:bg-mint-700"
          >
            <MessageCircle className="size-5" aria-hidden />
            {t('common.chatOnWhatsapp')}
          </a>
        </Container>
      </div>
      <Container className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="max-w-xs">
          <Logo inverted />
          <p className="mt-4 text-sm text-white/70">{t('footer.tagline')}</p>
          <p className="mt-5 mb-2 text-sm font-bold">{t('footer.follow')}</p>
          <ul className="flex gap-2">
            {social
              .filter((s) => settings?.socialLinks[s.key])
              .map((s) => (
                <li key={s.key}>
                  <a
                    href={settings!.socialLinks[s.key]!}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={s.label}
                    className="grid size-10 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20"
                  >
                    <svg viewBox="0 0 24 24" className="size-5 fill-current" aria-hidden>
                      <path d={s.path} />
                    </svg>
                  </a>
                </li>
              ))}
          </ul>
        </div>
        <nav aria-labelledby="f-shop">
          <h2 id="f-shop" className={heading}>
            {t('footer.shop')}
          </h2>
          <ul>
            {categories?.map((c) => (
              <li key={c.id}>
                <Link to={`/category/${c.slug}`} className={link}>
                  {pick(c.name, lang)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-labelledby="f-help">
          <h2 id="f-help" className={heading}>
            {t('footer.help')}
          </h2>
          <ul>
            <li>
              <Link to="/track" className={link}>
                {t('common.trackOrder')}
              </Link>
            </li>
            <li>
              <Link to="/returns" className={link}>
                {t('footer.returns')}
              </Link>
            </li>
            <li>
              <Link to="/contact" className={link}>
                {t('footer.contact')}
              </Link>
            </li>
            <li>
              <button type="button" onClick={() => ui.open('cookies')} className={link}>
                {t('footer.cookies')}
              </button>
            </li>
          </ul>
        </nav>
        <nav aria-labelledby="f-company">
          <h2 id="f-company" className={heading}>
            {t('footer.company')}
          </h2>
          <ul>
            <li>
              <Link to="/about" className={link}>
                {t('footer.about')}
              </Link>
            </li>
            <li>
              <Link to="/terms" className={link}>
                {t('footer.terms')}
              </Link>
            </li>
            <li>
              <Link to="/privacy" className={link}>
                {t('footer.privacy')}
              </Link>
            </li>
          </ul>
        </nav>
      </Container>
      <div className="border-t border-white/10">
        <Container className="flex flex-col gap-3 py-5 text-caption text-white/60 sm:flex-row sm:items-center sm:justify-between">
          <p>{t('footer.rights', { year: new Date().getFullYear() })}</p>
          {USE_MOCK && <p className="text-saffron-300">{t('common.mockBanner')}</p>}
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <Banknote className="size-4" aria-hidden />
              {t('footer.payment')}
            </span>
            <LanguageSwitcher tone="dark" />
          </div>
        </Container>
      </div>
    </footer>
  )
}
