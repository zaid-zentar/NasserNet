import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ImagePlus, Star, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { z } from 'zod'

import { FilterTabs, Panel } from '@/components/admin/Panel'
import { BoughtTogetherPicker, QuantityOffersEditor } from '@/components/admin/ProductExtras'
import { Button, Spinner } from '@/components/ui/Button'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Img } from '@/components/ui/Img'
import { Skeleton } from '@/components/ui/Skeleton'
import { ErrorState } from '@/components/ui/States'
import { useCategories } from '@/hooks/queries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { api } from '@/lib/api'
import { pick } from '@/lib/formatters'
import type { Language, Product, ProductCreate, QuantityOffer } from '@/lib/types'
import { cn } from '@/lib/utils'

const int = z.coerce.number<number>().int('number').min(0, 'number')
const schema = z
  .object({
    title: z.object({
      fr: z.string().trim().min(1, 'required'),
      en: z.string().trim().min(1, 'required'),
      ar: z.string().trim().min(1, 'required'),
    }),
    description: z.object({ fr: z.string(), en: z.string(), ar: z.string() }),
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug'),
    categoryId: z.string().min(1, 'required'),
    priceBefore: int.refine((v) => v > 0, 'number'),
    priceAfter: int.refine((v) => v > 0, 'number'),
    stock: int,
    sizes: z.string(),
    isActive: z.boolean(),
    isFeatured: z.boolean(),
  })
  .refine((v) => v.priceAfter <= v.priceBefore, { path: ['priceAfter'], message: 'priceAfter' })
type Values = z.infer<typeof schema>

const MAX_BYTES = 5 * 1024 * 1024
const TYPES = ['image/jpeg', 'image/png', 'image/webp']

function toValues(p?: Product): Values {
  return {
    title: p?.title ?? { fr: '', en: '', ar: '' },
    description: p?.description ?? { fr: '', en: '', ar: '' },
    slug: p?.slug ?? '',
    categoryId: p?.categoryId ?? '',
    priceBefore: p?.priceBefore ?? 0,
    priceAfter: p?.priceAfter ?? 0,
    stock: p?.stock ?? 0,
    sizes: (p?.variants ?? [])
      .map((v) => v.size)
      .filter(Boolean)
      .join(', '),
    isActive: p?.isActive ?? true,
    isFeatured: p?.isFeatured ?? false,
  }
}

function ImagesField({
  images,
  setImages,
}: {
  images: string[]
  setImages: (v: string[]) => void
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(0)
  const [error, setError] = useState('')

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setError('')
    const valid = Array.from(files).filter((f) => {
      if (!TYPES.includes(f.type)) return (setError(t('admin.form.errors.fileType')), false)
      if (f.size > MAX_BYTES) return (setError(t('admin.form.errors.fileSize')), false)
      return true
    })
    setUploading(valid.length)
    const urls: string[] = []
    for (const f of valid) {
      urls.push(await api.admin.uploadImage(f))
      setUploading((n) => n - 1)
    }
    setImages([...images, ...urls])
    if (input.current) input.current.value = ''
  }

  return (
    <div>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {images.map((src, i) => (
          <li key={src} className="group relative">
            <Img
              src={src}
              alt={t('product.image', { n: i + 1 })}
              sizes="160px"
              wrapperClassName={cn(
                'aspect-[4/5] rounded-xl ring-2',
                i === 0 ? 'ring-brand-600' : 'ring-transparent',
              )}
            />
            {i === 0 && (
              <span className="absolute start-1.5 top-1.5 rounded-full bg-brand-600 px-2 py-0.5 text-[0.65rem] font-semibold text-white">
                1
              </span>
            )}
            <div className="absolute end-1.5 top-1.5 flex gap-1">
              {i > 0 && (
                <button
                  type="button"
                  onClick={() => setImages([src, ...images.filter((x) => x !== src)])}
                  aria-label={t('admin.form.makeCover')}
                  title={t('admin.form.makeCover')}
                  className="grid size-7 place-items-center rounded-full bg-surface/95 text-ink shadow-sm hover:bg-saffron-100"
                >
                  <Star className="size-3.5" aria-hidden />
                </button>
              )}
              <button
                type="button"
                onClick={() => setImages(images.filter((x) => x !== src))}
                aria-label={t('admin.form.removeImage', { n: i + 1 })}
                className="grid size-7 place-items-center rounded-full bg-surface/95 text-ink shadow-sm hover:bg-sale-50 hover:text-sale-600"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </div>
          </li>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <li key={`u-${i}`} className="grid aspect-[4/5] place-items-center rounded-xl bg-mist">
            <Spinner className="size-6 text-brand-600" />
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line-strong p-2 text-center text-caption font-semibold text-muted transition-colors hover:border-brand-600 hover:bg-brand-50 hover:text-brand-700"
          >
            <ImagePlus className="size-6" aria-hidden />
            {uploading ? t('admin.form.uploading') : t('admin.form.upload')}
          </button>
        </li>
      </ul>
      <input
        ref={input}
        type="file"
        accept={TYPES.join(',')}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => void onFiles(e.target.files)}
      />
      <p className="mt-2 text-caption text-muted">{t('admin.form.imagesHint')}</p>
      {error && (
        <p role="alert" className="mt-1 text-caption font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

export default function ProductFormPage() {
  const { id } = useParams()
  const isNew = !id || id === 'new'
  const { t } = useTranslation()
  const lang = useLang()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Language>(lang)
  const [images, setImages] = useState<string[]>([])
  const { data: categories } = useCategories()
  const existing = useQuery({
    queryKey: ['admin', 'product', id],
    queryFn: () => api.admin.product(id!),
    enabled: !isNew,
  })
  useDocumentMeta(isNew ? t('admin.form.newTitle') : t('admin.form.editTitle'))

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isDirty },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues() })
  useEffect(() => {
    if (existing.data) reset(toValues(existing.data))
  }, [existing.data, reset])
  const [offers, setOffers] = useState<QuantityOffer[]>([])
  const [paired, setPaired] = useState<string[]>([])
  const [loadedFrom, setLoadedFrom] = useState(existing.data)
  if (existing.data !== loadedFrom) {
    setLoadedFrom(existing.data)
    if (existing.data) {
      setImages(existing.data.images)
      setOffers(existing.data.quantityOffers ?? [])
      setPaired(existing.data.boughtTogether ?? [])
    }
  }
  const priceAfter = Number(useWatch({ control, name: 'priceAfter' })) || 0

  const save = useMutation({
    mutationFn: (v: Values) => {
      const body: ProductCreate = {
        title: v.title,
        description: v.description,
        slug: v.slug,
        categoryId: v.categoryId,
        priceBefore: v.priceBefore,
        priceAfter: v.priceAfter,
        stock: v.stock,
        images,
        variants: v.sizes
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((size) => ({ size, color: null })),
        isActive: v.isActive,
        isFeatured: v.isFeatured,
        // Sent only once used, so saving still works on a backend without these fields.
        ...(offers.length || existing.data?.quantityOffers
          ? { quantityOffers: offers.filter((o) => o.qty >= 2 && o.price > 0) }
          : {}),
        ...(paired.length || existing.data?.boughtTogether ? { boughtTogether: paired } : {}),
      }
      return isNew ? api.admin.createProduct(body) : api.admin.updateProduct(id!, body)
    },
    onSuccess: () => {
      toast.success(t('admin.form.saved'))
      void qc.invalidateQueries({ queryKey: ['admin'] })
      void qc.invalidateQueries({ queryKey: ['products'] })
      navigate('/admin/products')
    },
    onError: () => toast.error(t('errors.text')),
  })

  if (!isNew && existing.isError)
    return <ErrorState error={existing.error} onRetry={() => void existing.refetch()} />
  if (!isNew && existing.isLoading) return <Skeleton className="h-96 w-full rounded-2xl" />

  const e = (msg?: string) => (msg ? t(`admin.form.errors.${msg}`) : undefined)
  const langTabs = (['fr', 'ar', 'en'] as Language[]).map((l) => ({
    value: l,
    label: t(`lang.${l}`) + (errors.title?.[l] ? ' •' : ''),
  }))

  return (
    <form
      onSubmit={handleSubmit((v) => save.mutate(v))}
      noValidate
      className="mx-auto flex max-w-5xl flex-col gap-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            to="/admin/products"
            aria-label={t('common.back')}
            className="grid size-10 place-items-center rounded-full hover:bg-surface"
          >
            <ArrowLeft className="size-5 flip-rtl" aria-hidden />
          </Link>
          <h2 className="font-display text-h3">
            {isNew ? t('admin.form.newTitle') : t('admin.form.editTitle')}
          </h2>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => navigate('/admin/products')}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            loading={save.isPending}
            disabled={!isNew && !isDirty && images === existing.data?.images}
          >
            {t('common.save')}
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <Panel
            title={t('admin.form.general')}
            action={
              <FilterTabs
                label={t('common.language')}
                value={tab}
                onChange={setTab}
                options={langTabs}
              />
            }
          >
            {(['fr', 'ar', 'en'] as Language[]).map((l) => (
              <div
                key={l}
                hidden={tab !== l}
                className="flex flex-col gap-4"
                lang={l}
                dir={l === 'ar' ? 'rtl' : 'ltr'}
              >
                <Field
                  label={`${t('admin.form.titleField')} (${l.toUpperCase()})`}
                  error={e(errors.title?.[l]?.message)}
                >
                  {(p) => <Input {...p} {...register(`title.${l}`)} />}
                </Field>
                <Field label={`${t('admin.form.descriptionField')} (${l.toUpperCase()})`}>
                  {(p) => <Textarea {...p} {...register(`description.${l}`)} rows={5} />}
                </Field>
              </div>
            ))}
          </Panel>
          <Panel title={t('admin.form.images')}>
            <ImagesField images={images} setImages={setImages} />
          </Panel>
        </div>

        <div className="flex flex-col gap-5">
          <Panel title={t('admin.form.pricing')}>
            <div className="grid grid-cols-2 gap-4">
              <Field label={t('admin.form.priceBefore')} error={e(errors.priceBefore?.message)}>
                {(p) => (
                  <Input
                    {...p}
                    {...register('priceBefore')}
                    type="number"
                    inputMode="numeric"
                    min={0}
                  />
                )}
              </Field>
              <Field label={t('admin.form.priceAfter')} error={e(errors.priceAfter?.message)}>
                {(p) => (
                  <Input
                    {...p}
                    {...register('priceAfter')}
                    type="number"
                    inputMode="numeric"
                    min={0}
                  />
                )}
              </Field>
              <Field
                label={t('admin.form.stock')}
                error={e(errors.stock?.message)}
                className="col-span-2"
              >
                {(p) => (
                  <Input {...p} {...register('stock')} type="number" inputMode="numeric" min={0} />
                )}
              </Field>
            </div>
          </Panel>
          <Panel title={t('admin.offers.title')}>
            <QuantityOffersEditor value={offers} onChange={setOffers} unitPrice={priceAfter} />
          </Panel>
          <Panel title={t('admin.bundle.title')}>
            <BoughtTogetherPicker value={paired} onChange={setPaired} productId={id} />
          </Panel>
          <Panel title={t('admin.form.category')}>
            <div className="flex flex-col gap-4">
              <Field label={t('admin.form.category')} error={e(errors.categoryId?.message)}>
                {(p) => (
                  <Select {...p} {...register('categoryId')}>
                    <option value="" disabled>
                      —
                    </option>
                    {categories?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {pick(c.name, lang)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field
                label={t('admin.form.slug')}
                hint={t('admin.form.slugHint')}
                error={e(errors.slug?.message)}
              >
                {(p) => <Input {...p} {...register('slug')} dir="ltr" />}
              </Field>
              <Field label={t('admin.form.variants')} hint={t('admin.form.variantsHint')}>
                {(p) => <Input {...p} {...register('sizes')} dir="ltr" />}
              </Field>
            </div>
          </Panel>
          <Panel title={t('admin.form.visibility')}>
            <Checkbox label={t('admin.form.isActive')} {...register('isActive')} />
            <Checkbox label={t('admin.form.isFeatured')} {...register('isFeatured')} />
          </Panel>
        </div>
      </div>
    </form>
  )
}
