import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Package, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Panel } from '@/components/admin/Panel'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Field'
import { Img } from '@/components/ui/Img'
import { Price } from '@/components/ui/Price'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useAdminCategories } from '@/hooks/adminQueries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { api, errorMessage } from '@/lib/api'
import { pick } from '@/lib/formatters'
import type { Product } from '@/lib/types'
import { cn } from '@/lib/utils'

export default function ProductsPage() {
  const { t } = useTranslation()
  const lang = useLang()
  const qc = useQueryClient()
  useDocumentMeta(t('admin.nav.products'))
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [toDelete, setToDelete] = useState<Product | null>(null)
  const { data: categories } = useAdminCategories()
  const list = useQuery({
    queryKey: ['admin', 'products', search, categoryId],
    queryFn: () => api.admin.products({ search, categoryId: categoryId || undefined }),
  })
  const del = useMutation({
    mutationFn: (id: string) => api.admin.deleteProduct(id),
    onSuccess: () => {
      toast.success(t('admin.products.deleted'))
      setToDelete(null)
      void qc.invalidateQueries({ queryKey: ['admin', 'products'] })
      void qc.invalidateQueries({ queryKey: ['products'] })
    },
    onError: (e) => toast.error(errorMessage(t, e)),
  })

  const catName = (id: string) => pick(categories?.find((c) => c.id === id)?.name, lang)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1 sm:max-w-sm">
          <span className="sr-only">{t('admin.products.search')}</span>
          <Search
            className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('admin.products.search')}
            className="h-10 rounded-full ps-10 text-sm"
          />
        </label>
        <label className="sm:w-56">
          <span className="sr-only">{t('admin.form.category')}</span>
          <Select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="h-10 rounded-full py-0 text-sm"
          >
            <option value="">{t('common.allCategories')}</option>
            {categories?.map((c) => (
              <option key={c.id} value={c.id}>
                {pick(c.name, lang)}
              </option>
            ))}
          </Select>
        </label>
        <ButtonLink
          to="/admin/products/new"
          icon={<Plus className="size-4" aria-hidden />}
          className="sm:ms-auto"
        >
          {t('admin.products.new')}
        </ButtonLink>
      </div>

      <Panel className="p-0 sm:p-0">
        {list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : list.data?.length === 0 ? (
          <EmptyState
            icon={<Package aria-hidden />}
            title={t('admin.products.empty')}
            action={<ButtonLink to="/admin/products/new">{t('admin.products.new')}</ButtonLink>}
          />
        ) : (
          <ul className="divide-y divide-line">
            <li
              className="hidden grid-cols-[minmax(0,2.4fr)_1fr_1fr_0.7fr_0.9fr_5.5rem] gap-4 px-5 py-3 text-caption font-semibold text-muted lg:grid"
              aria-hidden
            >
              <span>{t('admin.products.product')}</span>
              <span>{t('admin.form.category')}</span>
              <span>{t('admin.products.price')}</span>
              <span>{t('admin.products.stock')}</span>
              <span>{t('admin.products.status')}</span>
              <span />
            </li>
            {list.isLoading &&
              Array.from({ length: 8 }, (_, i) => (
                <li key={i} className="px-5 py-3">
                  <Skeleton className="h-12" />
                </li>
              ))}
            {list.data?.map((p) => (
              <li
                key={p.id}
                className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 lg:grid-cols-[minmax(0,2.4fr)_1fr_1fr_0.7fr_0.9fr_5.5rem] lg:px-5"
              >
                <span className="flex min-w-0 items-center gap-3">
                  {p.images[0] ? (
                    <Img
                      src={p.images[0]}
                      alt=""
                      sizes="48px"
                      wrapperClassName="aspect-[4/5] w-12 shrink-0 rounded-lg"
                    />
                  ) : (
                    <span className="grid aspect-[4/5] w-12 shrink-0 place-items-center rounded-lg bg-mist">
                      <Package className="size-5 text-subtle" aria-hidden />
                    </span>
                  )}
                  <span className="min-w-0">
                    <Link
                      to={`/admin/products/${p.id}`}
                      className="line-clamp-1 text-sm font-semibold hover:text-brand-700"
                    >
                      {pick(p.title, lang)}
                    </Link>
                    <span className="block truncate text-caption text-muted" dir="ltr">
                      /{p.slug}
                    </span>
                  </span>
                </span>
                <span className="hidden text-sm text-ink-2 lg:block">{catName(p.categoryId)}</span>
                <Price
                  value={p.priceAfter}
                  before={p.priceBefore}
                  size="sm"
                  className="hidden lg:inline-flex"
                />
                <span
                  className={cn(
                    'tabular hidden text-sm font-semibold lg:block',
                    p.stock <= 3 && 'text-sale-600',
                  )}
                >
                  {p.stock}
                </span>
                <span className="hidden flex-wrap gap-1 lg:flex">
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-caption font-semibold',
                      p.isActive ? 'bg-mint-50 text-mint-700' : 'bg-mist text-muted',
                    )}
                  >
                    {p.isActive ? t('admin.products.active') : t('admin.products.hidden')}
                  </span>
                  {p.isFeatured && (
                    <span className="rounded-full bg-saffron-100 px-2 py-0.5 text-caption font-semibold text-saffron-700">
                      {t('admin.products.featured')}
                    </span>
                  )}
                </span>
                <span className="flex justify-end gap-1">
                  <Link
                    to={`/admin/products/${p.id}`}
                    aria-label={`${t('common.edit')} ${pick(p.title, lang)}`}
                    className="grid size-9 place-items-center rounded-full text-muted hover:bg-mist hover:text-ink"
                  >
                    <Pencil className="size-4" aria-hidden />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setToDelete(p)}
                    aria-label={`${t('common.delete')} ${pick(p.title, lang)}`}
                    className="grid size-9 place-items-center rounded-full text-muted hover:bg-sale-50 hover:text-sale-600"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </span>
                <span className="col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-muted lg:hidden">
                  <Price value={p.priceAfter} before={p.priceBefore} size="sm" />
                  <span className={cn(p.stock <= 3 && 'font-semibold text-sale-600')}>
                    {t('admin.products.stock')}: {p.stock}
                  </span>
                  <span>
                    {p.isActive ? t('admin.products.active') : t('admin.products.hidden')}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Sheet
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        side="center"
        title={t('common.delete')}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setToDelete(null)} data-autofocus>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={del.isPending}
              onClick={() => toDelete && del.mutate(toDelete.id)}
            >
              {t('common.delete')}
            </Button>
          </div>
        }
      >
        <p className="p-5">
          {toDelete && t('admin.products.confirmDelete', { name: pick(toDelete.title, lang) })}
        </p>
      </Sheet>
    </div>
  )
}
