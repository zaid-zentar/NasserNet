import { Link } from 'react-router-dom'

import { cn } from '@/lib/utils'

/** The doorway arch: the NasserNet mark. */
export function LogoMark({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-7', className)} aria-hidden>
      <path
        d="M6 29V14.5C6 8.7 10.5 4 16 4s10 4.7 10 10.5V29Z"
        className={inverted ? 'fill-paper' : 'fill-ink'}
      />
      <path
        d="M11 29V16.2c0-3 2.2-5.4 5-5.4s5 2.4 5 5.4V29Z"
        className={inverted ? 'fill-ink' : 'fill-paper'}
      />
    </svg>
  )
}

/** Wordmark: the arch and "NasserNet" in the light serif. */
export function Logo({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <Link
      to="/"
      dir="ltr"
      aria-label="NasserNet"
      className={cn('inline-flex shrink-0 items-center gap-2 rounded-lg', className)}
    >
      <LogoMark inverted={inverted} />
      <span
        className={cn(
          'font-[Fraunces,Fraunces_Fallback,Georgia,serif] text-[1.55rem] leading-none font-normal tracking-[-0.02em]',
          inverted ? 'text-paper' : 'text-ink',
        )}
      >
        NasserNet
      </span>
    </Link>
  )
}
