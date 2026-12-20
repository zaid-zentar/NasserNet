import { useQuery } from '@tanstack/react-query'
import { Search, TrendingUp, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { Img } from '@/components/ui/Img'
import { Price } from '@/components/ui/Price'
import { useLang } from '@/hooks/useLang'
import { api } from '@/lib/api'
import { pick } from '@/lib/formatters'
import { cn } from '@/lib/utils'

type Option =
  | { kind: 'term'; label: string; to: string }
  | { kind: 'category'; label: string; to: string; image: string }
  | { kind: 'product'; label: string; to: string; image: string; price: number; before: number }

/** Search combobox with live suggestions (products, categories, popular terms). */
export function SearchBar({
  className,
  autoFocus,
  onNavigate,
}: {
  className?: string
  autoFocus?: boolean
  onNavigate?: () => void
}) {
  const { t } = useTranslation()
  const lang = useLang()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const [value, setValue] = useState(location.pathname === '/shop' ? (params.get('q') ?? '') : '')
  const [debounced, setDebounced] = useState(value)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const listId = useId()
  const root = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value.trim()), 140)
    return () => clearTimeout(id)
  }, [value])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const { data } = useQuery({
    queryKey: ['suggest', debounced],
    queryFn: () => api.searchSuggestions(debounced),
    enabled: debounced.length > 0,
    staleTime: 60_000,
  })

  const options: Option[] = useMemo(() => {
    if (!debounced) {
      const terms = t('search.popularTerms', { returnObjects: true }) as unknown
      return (Array.isArray(terms) ? (terms as string[]) : []).map((term) => ({
        kind: 'term' as const,
        label: term,
        to: `/shop?q=${encodeURIComponent(term)}`,
      }))
    }
    return [
      ...(data?.categories ?? []).map((c) => ({
        kind: 'category' as const,
        label: pick(c.name, lang),
        to: `/category/${c.slug}`,
        image: c.image,
      })),
      ...(data?.products ?? []).map((p) => ({
        kind: 'product' as const,
        label: pick(p.title, lang),
        to: `/product/${p.slug}`,
        image: p.images[0] ?? '',
        price: p.priceAfter,
        before: p.priceBefore,
      })),
    ]
  }, [debounced, data, lang, t])

  const go = (to: string) => {
    setOpen(false)
    setActive(-1)
    input.current?.blur()
    onNavigate?.()
    navigate(to)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const chosen = options[active]
    if (chosen) return go(chosen.to)
    const q = value.trim()
    go(q ? `/shop?q=${encodeURIComponent(q)}` : '/shop')
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((i) => (i + 1) % Math.max(1, options.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i <= 0 ? options.length - 1 : i - 1))
    } else if (e.key === 'Escape') {
      setOpen(false)
      setActive(-1)
    }
  }

  const firstProduct = options.findIndex((o) => o.kind === 'product')
  const showPanel = open && (options.length > 0 || debounced.length > 0)

  return (
    <form ref={root} role="search" onSubmit={submit} className={cn('relative', className)}>
      <label htmlFor={`${listId}-input`} className="sr-only">
        {t('search.label')}
      </label>
      <div className="group relative flex h-12 items-center rounded-full border-2 border-ink bg-surface transition-shadow focus-within:shadow-[0_0_0_4px_var(--color-brand-100)] focus-within:border-brand-600">
        <Search className="pointer-events-none ms-4 size-5 shrink-0 text-muted" aria-hidden />
        <input
          ref={input}
          id={`${listId}-input`}
          type="search"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          autoFocus={autoFocus}
          placeholder={t('search.placeholder')}
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setOpen(true)
            setActive(-1)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-base text-ink outline-none placeholder:text-subtle focus-visible:outline-none"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              setValue('')
              input.current?.focus()
            }}
            aria-label={t('common.close')}
            className="me-1 grid size-8 place-items-center rounded-full text-muted hover:bg-mist"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
        <button
          type="submit"
          className="me-1 hidden h-9 items-center rounded-full bg-brand-600 px-5 text-sm font-semibold text-white hover:bg-brand-700 sm:inline-flex"
        >
          {t('common.search')}
        </button>
      </div>

      {showPanel && (
        <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <ul
            id={listId}
            role="listbox"
            aria-label={t('search.label')}
            className="max-h-[60dvh] overflow-y-auto p-2"
          >
            {!debounced && (
              <li
                role="presentation"
                className="px-3 pt-2 pb-1 text-caption font-semibold text-muted"
              >
                {t('search.popular')}
              </li>
            )}
            {options.map((o, i) => (
              <li key={`${o.kind}-${o.to}`} role="presentation">
                {o.kind === 'product' && i === firstProduct && (
                  <p className="px-3 pt-3 pb-1 text-caption font-semibold text-muted">
                    {t('search.products')}
                  </p>
                )}
                {o.kind === 'category' && i === 0 && (
                  <p className="px-3 pt-2 pb-1 text-caption font-semibold text-muted">
                    {t('search.categories')}
                  </p>
                )}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => go(o.to)}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2',
                    i === active && 'bg-mist',
                  )}
                >
                  {o.kind === 'term' && <TrendingUp className="size-4 text-muted" aria-hidden />}
                  {o.kind !== 'term' && (
                    <Img
                      src={o.image}
                      alt=""
                      sizes="48px"
                      fit={o.kind === 'category' ? 'contain' : 'cover'}
                      wrapperClassName={cn(
                        'size-12 shrink-0 rounded-lg',
                        o.kind === 'category' && 'bg-brand-50 p-1.5',
                      )}
                    />
                  )}
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{o.label}</span>
                  {o.kind === 'product' && (
                    <Price value={o.price} before={o.before} size="sm" className="shrink-0" />
                  )}
                </div>
              </li>
            ))}
            {debounced && options.length === 0 && data && (
              <li role="presentation" className="px-3 py-4 text-sm text-muted">
                {t('search.noSuggestions', { q: debounced })}
              </li>
            )}
          </ul>
          {debounced && (
            <button
              type="submit"
              className="flex w-full items-center gap-2 border-t border-line px-5 py-3 text-start text-sm font-semibold text-brand-700 hover:bg-brand-50"
            >
              <Search className="size-4" aria-hidden />
              {t('search.seeAll', { q: debounced })}
            </button>
          )}
        </div>
      )}
    </form>
  )
}
