import { AnimatePresence, m, useReducedMotion, type PanInfo } from 'framer-motion'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Img } from '@/components/ui/Img'
import { cn } from '@/lib/utils'

const slides = [
  {
    image: 'local:hero/hero-fashion',
    to: '/category/fashion',
    tone: 'bg-brand-600 text-white',
    star: 'bg-white/12',
    cta: 'bg-white text-ink hover:bg-saffron-300',
  },
  {
    image: 'local:hero/hero-tech',
    to: '/category/electronics',
    tone: 'bg-ink text-white',
    star: 'bg-brand-500/30',
    cta: 'bg-saffron-400 text-ink hover:bg-saffron-300',
  },
  {
    image: 'local:hero/hero-home',
    to: '/category/home',
    tone: 'bg-saffron-400 text-ink',
    star: 'bg-white/30',
    cta: 'bg-ink text-white hover:bg-ink-2',
  },
] as const

const asides = [
  { image: 'local:products/babouche-saffron-1', to: '/category/shoes', tone: 'bg-saffron-100' },
  { image: 'local:products/argan-cream-1', to: '/category/beauty', tone: 'bg-mint-50' },
] as const

type Copy = { title: string; text: string; cta: string }

export function HeroCarousel() {
  const { t, i18n } = useTranslation()
  const reduce = useReducedMotion()
  const copy = t('home.hero', { returnObjects: true }) as unknown as Copy[]
  const asideCopy = t('home.heroAside', { returnObjects: true }) as unknown as Pick<
    Copy,
    'title' | 'cta'
  >[]
  const [[index, dir], setState] = useState<[number, number]>([0, 1])
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const rtl = i18n.dir() === 'rtl'
  const total = slides.length

  const go = useCallback(
    (next: number, d: number) => setState([(next + total) % total, d]),
    [total],
  )

  useEffect(() => {
    if (paused || hovered || reduce) return
    const id = setTimeout(() => go(index + 1, 1), 6500)
    return () => clearTimeout(id)
  }, [index, paused, hovered, reduce, go])

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const swipe = info.offset.x * (rtl ? -1 : 1)
    if (swipe < -60) go(index + 1, 1)
    else if (swipe > 60) go(index - 1, -1)
  }

  const slide = slides[index]!
  const c = copy[index]
  const shift = (d: number) => (reduce ? 0 : d * (rtl ? -48 : 48))

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)] lg:gap-4">
      <section
        aria-roledescription="carousel"
        aria-label={t('home.shopByCategory')}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocusCapture={() => setHovered(true)}
        onBlurCapture={() => setHovered(false)}
        className={cn(
          'relative isolate overflow-hidden rounded-3xl transition-colors duration-500',
          slide.tone,
        )}
      >
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          <m.div
            key={index}
            role="group"
            aria-roledescription="slide"
            aria-label={t('home.slide', { n: index + 1, total })}
            custom={dir}
            initial={{ opacity: 0, x: shift(dir) }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: shift(-dir) }}
            transition={{ duration: reduce ? 0.15 : 0.45, ease: [0.22, 1, 0.36, 1] }}
            drag={reduce ? false : 'x'}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.18}
            onDragEnd={onDragEnd}
            className="grid min-h-[17rem] grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-center gap-2 p-5 pb-14 sm:min-h-[22rem] sm:p-8 sm:pb-16 lg:min-h-[27rem] lg:p-12"
          >
            <div className="relative z-10 max-w-md">
              <h1 className="font-display text-[1.6rem] leading-[1.08] font-extrabold tracking-[-0.02em] text-balance sm:text-h1 lg:text-display">
                {c?.title}
              </h1>
              <p className="mt-3 line-clamp-3 max-w-sm text-sm opacity-85 sm:mt-4 sm:text-lg">
                {c?.text}
              </p>
              <Link
                to={slide.to}
                className={cn(
                  'mt-5 inline-flex h-11 items-center rounded-full px-5 text-sm font-bold transition-colors sm:mt-7 sm:h-12 sm:px-7 sm:text-base',
                  slide.cta,
                )}
              >
                {c?.cta}
              </Link>
            </div>
            <div className="relative -me-2 self-stretch sm:me-0">
              <div
                aria-hidden
                className={cn(
                  'khatam absolute top-1/2 left-1/2 aspect-square w-[118%] -translate-x-1/2 -translate-y-1/2',
                  slide.star,
                )}
              />
              <Img
                src={slide.image}
                alt=""
                priority={index === 0}
                sizes="(min-width: 1024px) 34vw, 45vw"
                fit="contain"
                draggable={false}
                wrapperClassName="relative h-full"
                className="pointer-events-none select-none"
              />
            </div>
          </m.div>
        </AnimatePresence>

        <div className="absolute inset-x-5 bottom-4 z-10 flex items-center gap-3 sm:inset-x-8 lg:inset-x-12 lg:bottom-6">
          <div className="flex items-center gap-1.5">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={t('home.goToSlide', { n: i + 1 })}
                aria-current={i === index}
                onClick={() => go(i, i > index ? 1 : -1)}
                className="grid h-8 min-w-6 place-items-center px-0.5"
              >
                <span
                  className={cn(
                    'block h-1.5 rounded-full bg-current transition-all duration-300',
                    i === index ? 'w-7 opacity-100' : 'w-2.5 opacity-40',
                  )}
                />
              </button>
            ))}
          </div>
          <div className="ms-auto flex gap-1">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? t('home.play') : t('home.pause')}
              className="grid size-9 place-items-center rounded-full hover:bg-current/10"
            >
              {paused ? (
                <Play className="size-4" aria-hidden />
              ) : (
                <Pause className="size-4" aria-hidden />
              )}
            </button>
            <button
              type="button"
              onClick={() => go(index - 1, -1)}
              aria-label={t('common.previous')}
              className="hidden size-9 place-items-center rounded-full hover:bg-current/10 sm:grid"
            >
              <ChevronLeft className="size-5 flip-rtl" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => go(index + 1, 1)}
              aria-label={t('common.next')}
              className="hidden size-9 place-items-center rounded-full hover:bg-current/10 sm:grid"
            >
              <ChevronRight className="size-5 flip-rtl" aria-hidden />
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-4">
        {asides.map((a, i) => (
          <Link
            key={a.to}
            to={a.to}
            className={cn(
              'group relative flex min-h-36 overflow-hidden rounded-3xl p-4 sm:p-6',
              a.tone,
            )}
          >
            <div className="relative z-10 flex max-w-[60%] flex-col justify-between">
              <p className="font-display text-base leading-tight font-bold sm:text-h3">
                {asideCopy[i]?.title}
              </p>
              <span className="mt-3 text-sm font-semibold text-brand-700 underline-offset-4 group-hover:underline">
                {asideCopy[i]?.cta}
              </span>
            </div>
            <Img
              src={a.image}
              alt=""
              sizes="(min-width: 1024px) 14vw, 25vw"
              wrapperClassName="!absolute -end-3 -bottom-4 w-[52%] aspect-[4/5] rounded-2xl rotate-[-4deg] transition-transform duration-500 group-hover:rotate-0"
            />
          </Link>
        ))}
      </div>
    </div>
  )
}
