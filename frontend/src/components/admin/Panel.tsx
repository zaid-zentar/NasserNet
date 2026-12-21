import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

export function Panel({
  title,
  action,
  children,
  className,
}: {
  title?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('rounded-2xl border border-line bg-surface p-4 sm:p-5', className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function FilterTabs<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string; count?: number }[]
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="scrollbar-none -mx-1 flex gap-1 overflow-x-auto px-1"
    >
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors',
            value === o.value
              ? 'bg-ink text-white'
              : 'bg-surface text-ink-2 ring-1 ring-line hover:bg-mist',
          )}
        >
          {o.label}
          {o.count != null && (
            <span
              className={cn(
                'tabular text-caption',
                value === o.value ? 'text-white/70' : 'text-muted',
              )}
            >
              {o.count}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
