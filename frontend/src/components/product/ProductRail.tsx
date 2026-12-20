import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { Product } from '@/lib/types'
import { cn } from '@/lib/utils'

import { ProductCard, ProductCardSkeleton } from './ProductCard'

/** Horizontally scrolling row of product cards with scroll buttons on desktop. */
export function ProductRail({
  products,
  loading,
  label,
  className,
}: {
  products?: Product[]
  loading?: boolean
  label: string
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const ref = useRef<HTMLUListElement>(null)
  const [edges, setEdges] = useState({ start: true, end: false })
  const rtl = i18n.dir() === 'rtl'

  const update = useCallback(() => {
    const el = ref.current
    if (!el) return
    const pos = Math.abs(el.scrollLeft)
    setEdges({ start: pos < 8, end: pos + el.clientWidth >= el.scrollWidth - 8 })
  }, [])

  useEffect(() => {
    update()
    const el = ref.current
    el?.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      el?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [update, products])

  const scroll = (dir: 1 | -1) => {
    const el = ref.current
    if (!el) return
    el.scrollBy({ left: dir * (rtl ? -1 : 1) * el.clientWidth * 0.85, behavior: 'smooth' })
  }

  const btn =
    'absolute top-[38%] z-10 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-surface text-ink shadow-card ring-1 ring-line transition hover:bg-ink hover:text-white disabled:pointer-events-none disabled:opacity-0 lg:grid'

  return (
    <div className={cn('relative', className)}>
      <ul
        ref={ref}
        aria-label={label}
        className="scrollbar-none -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:scroll-px-6 sm:gap-5 sm:px-6 lg:mx-0 lg:scroll-px-0 lg:px-0"
      >
        {loading || !products
          ? Array.from({ length: 6 }, (_, i) => (
              <li
                key={i}
                className="w-[44%] shrink-0 snap-start sm:w-[30%] lg:w-[calc((100%-5rem)/5)]"
              >
                <ProductCardSkeleton />
              </li>
            ))
          : products.map((p) => (
              <li
                key={p.id}
                className="w-[44%] shrink-0 snap-start sm:w-[30%] lg:w-[calc((100%-5rem)/5)]"
              >
                <ProductCard product={p} />
              </li>
            ))}
      </ul>
      <button
        type="button"
        className={cn(btn, '-start-5')}
        onClick={() => scroll(-1)}
        disabled={edges.start}
        aria-label={t('common.previous')}
      >
        <ChevronLeft className="size-5 flip-rtl" aria-hidden />
      </button>
      <button
        type="button"
        className={cn(btn, '-end-5')}
        onClick={() => scroll(1)}
        disabled={edges.end}
        aria-label={t('common.next')}
      >
        <ChevronRight className="size-5 flip-rtl" aria-hidden />
      </button>
    </div>
  )
}
