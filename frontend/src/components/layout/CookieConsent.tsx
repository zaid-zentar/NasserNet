import { AnimatePresence, m, useReducedMotion } from 'framer-motion'
import { Cookie } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'

import { Button } from '@/components/ui/Button'
import { Sheet } from '@/components/ui/Sheet'
import { readConsent, saveConsent } from '@/lib/consent'
import { ui, usePanel } from '@/store/uiStore'

type Choice = { analytics: boolean; functional: boolean }
const ALL: Choice = { analytics: true, functional: true }
const NONE: Choice = { analytics: false, functional: false }

function Toggle({
  title,
  text,
  checked,
  onChange,
  name,
}: {
  title: string
  text: string
  checked: boolean
  onChange: (v: boolean) => void
  name: string
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-2xl border border-line p-4">
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{text}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        name={name}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className="relative mt-1 h-6 w-11 shrink-0 rounded-full bg-line-strong transition-colors peer-checked:bg-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-500 after:absolute after:top-0.5 after:start-0.5 after:size-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-5 rtl:peer-checked:after:-translate-x-5"
      />
    </label>
  )
}

export function CookieConsent() {
  const { t } = useTranslation()
  const reduce = useReducedMotion()
  const settingsOpen = usePanel() === 'cookies'
  // Shown on first render (not after a delay): a late-appearing banner would
  // become the page's largest paint and hurt LCP.
  const [visible, setVisible] = useState(() => readConsent() === null)
  const [choice, setChoice] = useState<Choice>(NONE)

  // Reset the toggles to the stored choice each time the settings open.
  const [wasOpen, setWasOpen] = useState(settingsOpen)
  if (wasOpen !== settingsOpen) {
    setWasOpen(settingsOpen)
    if (settingsOpen) {
      const stored = readConsent()
      setChoice(stored ? { analytics: stored.analytics, functional: stored.functional } : NONE)
    }
  }

  const decide = (value: Choice) => {
    saveConsent(value)
    setVisible(false)
    ui.close()
    toast.success(t('cookies.saved'))
  }

  return (
    <>
      <AnimatePresence>
        {visible && !settingsOpen && (
          <m.section
            aria-labelledby="cookie-title"
            initial={false}
            animate={{ y: 0, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { y: 40, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-3xl rounded-3xl border border-line bg-surface p-5 shadow-drawer lg:bottom-5"
          >
            <div className="flex flex-col gap-4 md:flex-row md:items-center">
              <div className="flex gap-3">
                <Cookie className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden />
                <div>
                  <h2 id="cookie-title" className="font-semibold">
                    {t('cookies.title')}
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    {t('cookies.text')}{' '}
                    <Link
                      to="/privacy"
                      className="font-medium text-ink underline underline-offset-2"
                    >
                      {t('footer.privacy')}
                    </Link>
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2 md:flex-col">
                <Button size="sm" onClick={() => decide(ALL)} data-testid="cookies-accept">
                  {t('cookies.accept')}
                </Button>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => decide(NONE)}
                    data-testid="cookies-reject"
                  >
                    {t('cookies.reject')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => ui.open('cookies')}>
                    {t('cookies.settings')}
                  </Button>
                </div>
              </div>
            </div>
          </m.section>
        )}
      </AnimatePresence>

      <Sheet
        open={settingsOpen}
        onClose={ui.close}
        side="center"
        title={t('cookies.settings')}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => decide(NONE)}>
              {t('cookies.reject')}
            </Button>
            <Button onClick={() => decide(choice)}>{t('cookies.save')}</Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3 p-5">
          <p className="text-sm text-muted">{t('cookies.text')}</p>
          <div className="flex items-start justify-between gap-4 rounded-2xl bg-mist p-4">
            <div>
              <p className="font-semibold">{t('cookies.essential')}</p>
              <p className="text-sm text-muted">{t('cookies.essentialText')}</p>
            </div>
            <span className="shrink-0 rounded-full bg-mint-50 px-3 py-1 text-caption font-semibold text-mint-700">
              {t('cookies.always')}
            </span>
          </div>
          <Toggle
            name="functional"
            title={t('cookies.functional')}
            text={t('cookies.functionalText')}
            checked={choice.functional}
            onChange={(functional) => setChoice((c) => ({ ...c, functional }))}
          />
          <Toggle
            name="analytics"
            title={t('cookies.analytics')}
            text={t('cookies.analyticsText')}
            checked={choice.analytics}
            onChange={(analytics) => setChoice((c) => ({ ...c, analytics }))}
          />
        </div>
      </Sheet>
    </>
  )
}
