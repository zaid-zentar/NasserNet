import { Link } from 'react-router-dom'

import { cn } from '@/lib/utils'

/** Wordmark with the eight-pointed star (khatam) mark. */
export function Logo({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <Link
      to="/"
      dir="ltr"
      aria-label="NasserNet"
      className={cn('inline-flex shrink-0 items-center gap-2 rounded-lg', className)}
    >
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <path
          d="M16 1.5 20.6 6.4h6.9v6.9L32 16l-4.5 2.7v6.9h-6.9L16 30.5l-4.6-4.9H4.5v-6.9L0 16l4.5-2.7V6.4h6.9Z"
          className={inverted ? 'fill-white' : 'fill-brand-600'}
        />
        <circle cx="16" cy="16" r="5.2" className="fill-saffron-400" />
      </svg>
      <span
        className={cn(
          'font-[Bricolage_Grotesque,Bricolage_Fallback,Inter,sans-serif] text-[1.45rem] font-extrabold leading-none tracking-[-0.03em]',
          inverted ? 'text-white' : 'text-ink',
        )}
      >
        Nasser<span className={inverted ? 'text-saffron-300' : 'text-brand-600'}>Net</span>
      </span>
    </Link>
  )
}
