import { AnimatePresence, m, useReducedMotion } from 'framer-motion'
import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import { IconButton } from './Button'

type Side = 'start' | 'end' | 'bottom' | 'center'

interface SheetProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  side?: Side
  children: ReactNode
  footer?: ReactNode
  className?: string
  /** Visually hide the title (still announced). */
  hideTitle?: boolean
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Accessible drawer / dialog: focus trap, Escape to close, scroll lock, restores focus. */
export function Sheet({
  open,
  onClose,
  title,
  side = 'end',
  children,
  footer,
  className,
  hideTitle,
}: SheetProps) {
  const { t, i18n } = useTranslation()
  const reduce = useReducedMotion()
  const panel = useRef<HTMLDivElement>(null)
  const rtl = i18n.dir() === 'rtl'

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const { overflow, paddingInlineEnd } = document.body.style
    const scrollbar = window.innerWidth - document.documentElement.clientWidth
    document.body.style.overflow = 'hidden'
    if (scrollbar) document.body.style.paddingInlineEnd = `${scrollbar}px`
    const id = requestAnimationFrame(() => {
      const first = panel.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.current
      first?.focus()
    })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'Tab' && panel.current) {
        const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE))
        if (!items.length) return
        const firstEl = items[0]!
        const lastEl = items[items.length - 1]!
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault()
          lastEl.focus()
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault()
          firstEl.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(id)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      document.body.style.paddingInlineEnd = paddingInlineEnd
      previous?.focus?.()
    }
  }, [open, onClose])

  // Physical offset for the slide: "end" is the right edge in LTR, left in RTL.
  const fromRight = (side === 'end') !== rtl
  const offscreen =
    side === 'bottom'
      ? { y: '100%' }
      : side === 'center'
        ? { opacity: 0, scale: 0.96 }
        : { x: fromRight ? '100%' : '-100%' }

  const position: Record<Side, string> = {
    end: 'inset-y-0 end-0 h-dvh w-[min(26rem,92vw)] rounded-s-3xl',
    start: 'inset-y-0 start-0 h-dvh w-[min(22rem,88vw)] rounded-e-3xl',
    bottom: 'inset-x-0 bottom-0 max-h-[88dvh] rounded-t-3xl',
    center: 'inset-x-4 top-1/2 mx-auto max-h-[85dvh] max-w-lg -translate-y-1/2 rounded-3xl',
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60]">
          <m.div
            className="absolute inset-0 bg-ink/45 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.2 }}
            onClick={onClose}
            aria-hidden
          />
          <m.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby="sheet-title"
            tabIndex={-1}
            initial={reduce ? { opacity: 0 } : offscreen}
            animate={reduce ? { opacity: 1 } : { x: 0, y: 0, opacity: 1, scale: 1 }}
            exit={reduce ? { opacity: 0 } : offscreen}
            transition={{ duration: reduce ? 0.01 : 0.32, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              'absolute flex flex-col overflow-hidden bg-surface shadow-drawer outline-none',
              position[side],
              className,
            )}
          >
            <div
              className={cn(
                'flex items-center justify-between gap-3 px-5 pt-4 pb-3',
                !hideTitle && 'border-b border-line',
              )}
            >
              <h2
                id="sheet-title"
                className={cn('font-display text-h3 font-bold', hideTitle && 'sr-only')}
              >
                {title}
              </h2>
              <IconButton label={t('common.close')} onClick={onClose} className="-me-2 ms-auto">
                <X className="size-5" aria-hidden />
              </IconButton>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
            {footer && (
              <div className="border-t border-line bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
          </m.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
