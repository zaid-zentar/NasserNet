import { BadgeCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Img } from '@/components/ui/Img'
import { Skeleton } from '@/components/ui/Skeleton'
import { Stars } from '@/components/ui/Stars'
import { useReviews } from '@/hooks/queries'
import { useLang } from '@/hooks/useLang'
import { formatDate } from '@/lib/formatters'
import type { Product } from '@/lib/types'

import { ReviewForm } from './ReviewForm'

/** Rating summary, approved reviews with photos and the verified-buyer badge, and the review form. */
export function Reviews({ product }: { product: Product }) {
  const { t } = useTranslation()
  const lang = useLang()
  const { data: reviews, isLoading } = useReviews(product.id)
  const dist = [5, 4, 3, 2, 1].map((star) => {
    // Distribution from the approved reviews, scaled to the product's total count.
    const n = reviews?.filter((r) => r.rating === star).length ?? 0
    const share = reviews?.length ? n / reviews.length : 0
    return { star, share }
  })
  return (
    <div className="grid gap-8 md:grid-cols-[18rem_1fr]">
      <div>
        <p className="tabular font-display text-[3.5rem] leading-none">
          {product.ratingAvg.toFixed(1)}
        </p>
        <Stars value={product.ratingAvg} size={20} className="mt-2" />
        <p className="mt-1 text-sm text-muted">
          {t('product.basedOn', { count: product.ratingCount })}
        </p>
        <ul className="mt-5 flex flex-col gap-2">
          {dist.map(({ star, share }) => (
            <li key={star} className="flex items-center gap-3 text-sm">
              <span className="tabular w-16 shrink-0 text-muted">
                {t('product.stars', { count: star })}
              </span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-line" aria-hidden>
                <span
                  className="block h-full rounded-full bg-saffron-400"
                  style={{ width: `${share * 100}%` }}
                />
              </span>
              <span className="tabular w-10 shrink-0 text-end text-muted">
                {Math.round(share * 100)}%
              </span>
            </li>
          ))}
        </ul>
      </div>
      <ul className="flex flex-col divide-y divide-line">
        {isLoading &&
          Array.from({ length: 3 }, (_, i) => (
            <li key={i} className="py-4">
              <Skeleton className="h-16 w-full" />
            </li>
          ))}
        {reviews?.length === 0 && <li className="py-4 text-muted">{t('product.noReviews')}</li>}
        {reviews?.map((r) => (
          <li key={r.id} className="py-5 first:pt-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span
                className="grid size-9 place-items-center rounded-full bg-paper-2 text-sm font-semibold text-ink"
                aria-hidden
              >
                {r.authorName.charAt(0)}
              </span>
              <span className="font-semibold">{r.authorName}</span>
              <Stars value={r.rating} />
              <span className="text-caption text-muted">{formatDate(r.createdAt, lang)}</span>
            </div>
            <p className="mt-2 max-w-prose" dir="auto">
              {r.comment}
            </p>
            {!!r.photos?.length && (
              <ul className="mt-3 flex flex-wrap gap-2" aria-label={t('reviewForm.photos')}>
                {r.photos.map((url, i) => (
                  <li key={url}>
                    <a
                      href={url.startsWith('local:') ? undefined : url}
                      target="_blank"
                      rel="noreferrer"
                      className="block size-24 overflow-hidden rounded-xl bg-paper-2"
                    >
                      <Img
                        src={url}
                        alt={t('reviewForm.photoAlt', { name: r.authorName, n: i + 1 })}
                        sizes="96px"
                        wrapperClassName="size-24"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {r.verifiedBuyer && (
              <p className="mt-2 inline-flex items-center gap-1 text-caption font-medium text-mint-700">
                <BadgeCheck className="size-3.5" aria-hidden />
                {t('product.verified')}
              </p>
            )}
          </li>
        ))}
      </ul>
      <div className="border-t border-line pt-8 md:col-span-2">
        <ReviewForm productId={product.id} className="max-w-3xl" />
      </div>
    </div>
  )
}
