import { cn } from '@/lib/utils'

/** Shimmering placeholder block (a span, so it is valid inside text elements). */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn('skeleton block rounded-lg', className)} />
}
