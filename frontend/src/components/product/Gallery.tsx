import { AnimatePresence, m, useReducedMotion } from 'framer-motion'
import { ZoomIn } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Img } from '@/components/ui/Img'
import { Sheet } from '@/components/ui/Sheet'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { resolveImage } from '@/lib/images'
import { cn } from '@/lib/utils'

/** Main image with hover-zoom (desktop), swipeable strip (mobile), thumbnails and a full-screen zoom. */
export function Gallery({ images, alt }: { images: string[]; alt: string }) {
  const { t } = useTranslation()
  const reduce = useReducedMotion()
  const [active, setActive] = useState(0)
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null)
  const [full, setFull] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  const desktop = useMediaQuery('(min-width: 1024px)')

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setZoom({
      x: ((e.clientX - r.left) / r.width) * 100,
      y: ((e.clientY - r.top) / r.height) * 100,
    })
  }

  const onScroll = () => {
    const el = strip.current
    if (!el) return
    setActive(Math.round(Math.abs(el.scrollLeft) / el.clientWidth))
  }

  const current = resolveImage(images[active]!)

  return (
    <div className="flex flex-col gap-3 lg:flex-row-reverse lg:items-start">
      {/* Mobile: swipe strip */}
      {!desktop && (
        <div className="relative">
          <div
            ref={strip}
            onScroll={onScroll}
            className="scrollbar-none -mx-4 flex snap-x snap-mandatory overflow-x-auto sm:mx-0 sm:rounded-3xl"
          >
            {images.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={() => {
                  setActive(i)
                  setFull(true)
                }}
                className="w-full shrink-0 snap-center"
                aria-label={`${t('product.zoom')} ${i + 1}`}
              >
                <Img
                  src={src}
                  alt={i === 0 ? alt : `${alt}, ${t('product.image', { n: i + 1 })}`}
                  priority={i === 0}
                  sizes="100vw"
                  wrapperClassName="aspect-[4/5]"
                />
              </button>
            ))}
          </div>
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5" aria-hidden>
            {images.map((src, i) => (
              <span
                key={src}
                className={cn(
                  'h-1.5 rounded-full bg-ink transition-all',
                  i === active ? 'w-5 opacity-90' : 'w-1.5 opacity-30',
                )}
              />
            ))}
          </div>
        </div>
      )}

      {/* Desktop: main image with lens zoom */}
      {desktop && (
        <div
          className="relative flex-1 cursor-zoom-in overflow-hidden rounded-3xl"
          onMouseMove={onMove}
          onMouseLeave={() => setZoom(null)}
          onClick={() => setFull(true)}
        >
          <AnimatePresence mode="wait" initial={false}>
            <m.div
              key={active}
              initial={{ opacity: reduce ? 1 : 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: reduce ? 1 : 0 }}
              transition={{ duration: 0.2 }}
            >
              <Img
                src={images[active]!}
                alt={alt}
                priority={active === 0}
                sizes="(min-width: 1280px) 600px, 48vw"
                wrapperClassName="aspect-[4/5]"
              />
            </m.div>
          </AnimatePresence>
          {zoom && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-no-repeat"
              style={{
                backgroundImage: `url(${current.srcSet.split(', ').at(-1)?.split(' ')[0] ?? current.src})`,
                backgroundSize: '200%',
                backgroundPosition: `${zoom.x}% ${zoom.y}%`,
                backgroundColor: current.color,
              }}
            />
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setFull(true)
            }}
            aria-label={t('product.zoom')}
            className="absolute end-4 bottom-4 grid size-11 place-items-center rounded-full bg-surface/90 text-ink shadow-card hover:bg-surface"
          >
            <ZoomIn className="size-5" aria-hidden />
          </button>
        </div>
      )}

      {/* Thumbnails */}
      {desktop && images.length > 1 && (
        <ul className="flex w-20 flex-col gap-3" aria-label={t('product.gallery')}>
          {images.map((src, i) => (
            <li key={src}>
              <button
                type="button"
                onClick={() => setActive(i)}
                onMouseEnter={() => setActive(i)}
                aria-label={t('product.image', { n: i + 1 })}
                aria-current={i === active}
                className={cn(
                  'block w-full overflow-hidden rounded-xl ring-2 ring-offset-2 transition',
                  i === active ? 'ring-ink' : 'ring-transparent hover:ring-line-strong',
                )}
              >
                <Img src={src} alt="" sizes="80px" wrapperClassName="aspect-[4/5]" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Sheet
        open={full}
        onClose={() => setFull(false)}
        side="center"
        title={alt}
        className="max-w-3xl"
      >
        <div className="flex flex-col gap-3 p-4">
          <Img
            src={images[active]!}
            alt={alt}
            sizes="(min-width: 768px) 720px, 92vw"
            wrapperClassName="aspect-[4/5] rounded-2xl max-h-[65dvh] mx-auto"
            fit="contain"
          />
          <div className="flex justify-center gap-2">
            {images.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={() => setActive(i)}
                aria-label={t('product.image', { n: i + 1 })}
                aria-current={i === active}
                className={cn(
                  'w-14 overflow-hidden rounded-lg ring-2 ring-offset-1',
                  i === active ? 'ring-ink' : 'ring-transparent',
                )}
              >
                <Img src={src} alt="" sizes="56px" wrapperClassName="aspect-[4/5]" />
              </button>
            ))}
          </div>
        </div>
      </Sheet>
    </div>
  )
}
