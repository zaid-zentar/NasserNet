import { useMutation } from '@tanstack/react-query'
import { Camera, CheckCircle2, Star, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/Button'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { api, errorMessage } from '@/lib/api'
import { normalizeMoroccanPhone } from '@/lib/formatters'
import { cn } from '@/lib/utils'

const MAX_PHOTOS = 3
const MAX_BYTES = 5 * 1024 * 1024
const TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** Photos and the verified-buyer phone only where the data layer supports them. */
const WITH_EXTRAS = api.features.reviewPhotos

/**
 * Review with optional photos. The phone number is only used by the backend to
 * check for a delivered order (verified buyer); it is never shown. Reviews
 * appear after an admin approves them.
 */
export function ReviewForm({ productId, className }: { productId: string; className?: string }) {
  const { t } = useTranslation()
  const id = useId()
  const fileInput = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  /** Honeypot: hidden from people; bots fill it in and the backend refuses the review. */
  const [website, setWebsite] = useState('')

  const submit = useMutation({
    mutationFn: () =>
      api.submitReview({
        productId,
        authorName: name.trim(),
        rating,
        comment: comment.trim(),
        website,
        ...(WITH_EXTRAS ? { photos, phone: normalizeMoroccanPhone(phone)! } : {}),
      }),
  })

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return
    const list = [...files].slice(0, MAX_PHOTOS - photos.length)
    const bad = list.find((f) => !TYPES.includes(f.type) || f.size > MAX_BYTES)
    if (bad) {
      setErrors((e) => ({ ...e, photos: t('reviewForm.errors.photo') }))
      return
    }
    setUploading(true)
    setErrors((e) => {
      const next = { ...e }
      delete next.photos
      return next
    })
    try {
      const urls = await Promise.all(list.map((f) => api.uploadReviewPhoto(f)))
      setPhotos((p) => [...p, ...urls].slice(0, MAX_PHOTOS))
    } catch {
      setErrors((e) => ({ ...e, photos: t('reviewForm.errors.upload') }))
    } finally {
      setUploading(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (name.trim().length < 2) next.name = t('reviewForm.errors.name')
    if (WITH_EXTRAS && !normalizeMoroccanPhone(phone)) next.phone = t('checkout.errors.phone')
    if (rating < 1) next.rating = t('reviewForm.errors.rating')
    if (comment.trim().length < 10) next.comment = t('reviewForm.errors.comment')
    setErrors(next)
    if (Object.keys(next).length === 0 && !submit.isPending) submit.mutate()
  }

  if (submit.isSuccess)
    return (
      <div
        role="status"
        className={cn('flex items-start gap-3 rounded-2xl bg-mint-50 p-5', className)}
      >
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-mint-700" aria-hidden />
        <div>
          <p className="font-semibold">{t('reviewForm.thanks')}</p>
          <p className="text-sm text-ink-2">{t('reviewForm.moderation')}</p>
        </div>
      </div>
    )

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      data-testid="review-form"
      className={cn('flex flex-col gap-4', className)}
    >
      <div aria-hidden="true" className="sr-only">
        <label>
          Website
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </label>
      </div>
      <h3 className="font-display text-h3">{t('reviewForm.title')}</h3>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{t('reviewForm.rating')}</legend>
        <div
          className="flex gap-1"
          role="radiogroup"
          aria-describedby={errors.rating ? `${id}-r` : undefined}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              className="cursor-pointer rounded-full p-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink"
            >
              <input
                type="radio"
                name={`${id}-rating`}
                className="sr-only"
                checked={rating === n}
                onChange={() => setRating(n)}
                aria-label={t('product.stars', { count: n })}
              />
              <Star
                className={cn(
                  'size-7',
                  n <= rating ? 'fill-saffron-400 text-saffron-400' : 'text-line-strong',
                )}
                strokeWidth={1.5}
                aria-hidden
              />
            </label>
          ))}
        </div>
        {errors.rating && (
          <p id={`${id}-r`} className="mt-1 text-caption text-danger">
            {errors.rating}
          </p>
        )}
      </fieldset>
      <div className={cn('grid gap-4', WITH_EXTRAS && 'sm:grid-cols-2')}>
        <Field label={t('reviewForm.name')} error={errors.name}>
          {(p) => (
            <Input
              {...p}
              className="h-12"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              maxLength={60}
            />
          )}
        </Field>
        {WITH_EXTRAS && (
          <Field label={t('checkout.phone')} hint={t('reviewForm.phoneHint')} error={errors.phone}>
            {(p) => (
              <Input
                {...p}
                className="h-12"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            )}
          </Field>
        )}
      </div>
      <Field label={t('reviewForm.comment')} error={errors.comment}>
        {(p) => (
          <Textarea
            {...p}
            rows={4}
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        )}
      </Field>
      {WITH_EXTRAS && (
        <div>
          <p className="text-sm font-semibold">{t('reviewForm.photos')}</p>
          <p className="text-caption text-muted">{t('reviewForm.photosHint')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {photos.map((url, i) => (
              <div key={url} className="relative size-20 overflow-hidden rounded-xl bg-paper-2">
                <img src={url} alt="" className="size-full object-cover" />
                <button
                  type="button"
                  onClick={() => setPhotos((p) => p.filter((x) => x !== url))}
                  aria-label={t('reviewForm.removePhoto', { n: i + 1 })}
                  className="absolute end-1 top-1 grid size-6 place-items-center rounded-full bg-ink/80 text-paper"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </div>
            ))}
            {photos.length < MAX_PHOTOS && (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={uploading}
                className="grid size-20 place-items-center rounded-xl border border-dashed border-line-strong text-muted transition-colors hover:border-ink hover:text-ink disabled:opacity-60"
              >
                <span className="flex flex-col items-center gap-1 text-caption">
                  <Camera className="size-5" strokeWidth={1.5} aria-hidden />
                  {uploading ? t('admin.form.uploading') : t('reviewForm.addPhoto')}
                </span>
              </button>
            )}
            <input
              ref={fileInput}
              type="file"
              accept={TYPES.join(',')}
              multiple
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => void onFiles(e.target.files)}
            />
          </div>
          {errors.photos && <p className="mt-1 text-caption text-danger">{errors.photos}</p>}
        </div>
      )}
      {submit.isError && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {errorMessage(t, submit.error)}
        </p>
      )}
      <Button
        type="submit"
        size="lg"
        loading={submit.isPending}
        disabled={uploading}
        className="self-start"
      >
        {t('reviewForm.submit')}
      </Button>
    </form>
  )
}
