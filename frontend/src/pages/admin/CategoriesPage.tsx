import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FolderTree, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { ImageUploadButton } from '@/components/admin/ImageUploadButton'
import { Panel } from '@/components/admin/Panel'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { Img } from '@/components/ui/Img'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { EmptyState } from '@/components/ui/States'
import { useAdminCategories } from '@/hooks/adminQueries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { api, ApiError, errorMessage } from '@/lib/api'
import { changedFields } from '@/lib/changes'
import { pick } from '@/lib/formatters'
import type { Category, CategoryCreate } from '@/lib/types'

const empty: CategoryCreate = { slug: '', name: { fr: '', en: '', ar: '' }, image: '', order: 1 }

export default function CategoriesPage() {
  const { t } = useTranslation()
  const lang = useLang()
  const qc = useQueryClient()
  useDocumentMeta(t('admin.nav.categories'))
  const { data: categories, isLoading } = useAdminCategories()
  const products = useQuery({
    queryKey: ['admin', 'products', '', ''],
    queryFn: () => api.admin.products({}),
  })
  const [editing, setEditingState] = useState<Category | 'new' | null>(null)
  const [draft, setDraft] = useState<CategoryCreate>(empty)
  const [uploading, setUploading] = useState(false)
  const setEditing = (next: Category | 'new' | null) => {
    if (next === 'new') setDraft({ ...empty, order: (categories?.length ?? 0) + 1 })
    else if (next)
      setDraft({ slug: next.slug, name: next.name, image: next.image, order: next.order })
    setEditingState(next)
  }

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['categories'] })
    void qc.invalidateQueries({ queryKey: ['admin'] })
  }
  const save = useMutation({
    mutationFn: async () => {
      // An empty slug: generated from the French name (create) or kept (update).
      const { slug, ...rest } = draft
      const body = slug.trim() ? { ...draft, slug: slug.trim() } : rest
      if (editing === 'new') return api.admin.createCategory(body as CategoryCreate)
      const before = editing as Category
      const changes = changedFields(before, body)
      return Object.keys(changes).length ? api.admin.updateCategory(before.id, changes) : before
    },
    onSuccess: () => {
      toast.success(t('admin.categories.saved'))
      setEditing(null)
      refresh()
    },
    onError: (err) => toast.error(errorMessage(t, err)),
  })
  const del = useMutation({
    mutationFn: (id: string) => api.admin.deleteCategory(id),
    onSuccess: () => {
      toast.success(t('admin.categories.deleted'))
      refresh()
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError && (err.reason === 'conflict' || err.message === 'category_in_use')
          ? t('admin.categories.inUse')
          : errorMessage(t, err),
      ),
  })

  const count = (id: string) => products.data?.filter((p) => p.categoryId === id).length ?? 0
  const valid =
    draft.name.fr && draft.name.ar && draft.name.en && draft.image.startsWith('https://')

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditing('new')}>
          {t('admin.categories.new')}
        </Button>
      </div>
      <Panel className="p-0 sm:p-0">
        {!isLoading && categories?.length === 0 ? (
          <EmptyState icon={<FolderTree aria-hidden />} title={t('admin.categories.new')} />
        ) : (
          <ul className="divide-y divide-line">
            {isLoading &&
              Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="p-4">
                  <Skeleton className="h-12" />
                </li>
              ))}
            {categories?.map((c) => (
              <li key={c.id} className="flex items-center gap-4 px-4 py-3 sm:px-5">
                <span className="tabular w-6 text-sm font-semibold text-muted">{c.order}</span>
                <Img
                  src={c.image}
                  alt=""
                  sizes="48px"
                  fit="contain"
                  wrapperClassName="size-12 shrink-0 rounded-xl bg-brand-50 p-1.5"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{pick(c.name, lang)}</span>
                  <span className="block truncate text-caption text-muted" dir="ltr">
                    /{c.slug}
                  </span>
                </span>
                <span className="hidden text-sm text-muted sm:block">
                  {t('admin.categories.products')}:{' '}
                  <span className="tabular font-semibold text-ink">{count(c.id)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setEditing(c)}
                  aria-label={`${t('common.edit')} ${pick(c.name, lang)}`}
                  className="grid size-9 place-items-center rounded-full text-muted hover:bg-mist hover:text-ink"
                >
                  <Pencil className="size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => del.mutate(c.id)}
                  aria-label={`${t('common.delete')} ${pick(c.name, lang)}`}
                  className="grid size-9 place-items-center rounded-full text-muted hover:bg-sale-50 hover:text-sale-600"
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Sheet
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? t('admin.categories.new') : t('common.edit')}
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              block
              disabled={!valid || uploading}
              loading={save.isPending}
              onClick={() => save.mutate()}
            >
              {t('common.save')}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4 p-5">
          {(['fr', 'ar', 'en'] as const).map((l) => (
            <Field key={l} label={`${t('admin.categories.name')} (${l.toUpperCase()})`}>
              {(p) => (
                <Input
                  {...p}
                  dir={l === 'ar' ? 'rtl' : 'ltr'}
                  value={draft.name[l]}
                  onChange={(e) =>
                    setDraft({ ...draft, name: { ...draft.name, [l]: e.target.value } })
                  }
                />
              )}
            </Field>
          ))}
          <Field label={t('admin.categories.slug')} hint={t('admin.form.slugHint')}>
            {(p) => (
              <Input
                {...p}
                dir="ltr"
                value={draft.slug}
                onChange={(e) => setDraft({ ...draft, slug: e.target.value.toLowerCase() })}
              />
            )}
          </Field>
          <Field label={t('admin.categories.image')}>
            {(p) => (
              <Input
                {...p}
                dir="ltr"
                value={draft.image}
                onChange={(e) => setDraft({ ...draft, image: e.target.value })}
                placeholder="https://res.cloudinary.com/…"
              />
            )}
          </Field>
          <ImageUploadButton
            onUploaded={(image) => setDraft((d) => ({ ...d, image }))}
            onBusy={setUploading}
          />
          <Field label={t('admin.categories.order')}>
            {(p) => (
              <Input
                {...p}
                type="number"
                min={1}
                value={draft.order}
                onChange={(e) => setDraft({ ...draft, order: Number(e.target.value) })}
              />
            )}
          </Field>
        </div>
      </Sheet>
    </div>
  )
}
