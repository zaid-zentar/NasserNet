import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('mx-auto w-full max-w-[86rem] px-4 sm:px-6 lg:px-8', className)}>
      {children}
    </div>
  )
}

export function SectionHeader({
  title,
  action,
  children,
  className,
  id,
}: {
  title: ReactNode
  action?: ReactNode
  children?: ReactNode
  className?: string
  id?: string
}) {
  return (
    <div
      className={cn(
        'mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 sm:mb-6',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id={id} className="font-display text-h2 font-bold tracking-tight">
          {title}
        </h2>
        {children}
      </div>
      {action}
    </div>
  )
}
