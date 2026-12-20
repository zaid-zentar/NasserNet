import { Check, ChevronDown, Globe } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useLang } from '@/hooks/useLang'
import { LANGUAGES } from '@/i18n'
import type { Language } from '@/lib/types'
import { cn } from '@/lib/utils'

export function LanguageSwitcher({
  tone = 'light',
  className,
}: {
  tone?: 'light' | 'dark'
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const lang = useLang()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const choose = (l: Language) => {
    void i18n.changeLanguage(l)
    setOpen(false)
  }

  return (
    <div ref={root} className={cn('relative', className)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t('common.language')}: ${t(`lang.${lang}`)}`}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold transition-colors',
          tone === 'dark' ? 'text-white/90 hover:bg-white/10' : 'text-ink hover:bg-mist',
        )}
      >
        <Globe className="size-4" aria-hidden />
        <span>{t(`lang.${lang}`)}</span>
        <ChevronDown
          className={cn('size-3.5 transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open && (
        <ul
          role="menu"
          className="absolute end-0 top-full z-50 mt-2 w-44 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 text-ink shadow-card"
        >
          {LANGUAGES.map((l) => (
            <li key={l} role="none">
              <button
                role="menuitemradio"
                aria-checked={l === lang}
                lang={l}
                dir={l === 'ar' ? 'rtl' : 'ltr'}
                onClick={() => choose(l)}
                className={cn(
                  'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-start text-sm font-medium hover:bg-mist',
                  l === 'ar' && 'font-[Cairo,Cairo_Fallback,sans-serif]',
                )}
              >
                {t(`lang.${l}`)}
                {l === lang && <Check className="size-4 text-brand-600" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
