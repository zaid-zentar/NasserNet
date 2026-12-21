import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BadgeCheck, Check, MessageSquare, X } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { FilterTabs, Panel } from '@/components/admin/Panel'
import { Button } from '@/components/ui/Button'
import { Img } from '@/components/ui/Img'
import { Skeleton } from '@/components/ui/Skeleton'
import { Stars } from '@/components/ui/Stars'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useLang } from '@/hooks/useLang'
import { api } from '@/lib/api'
import { formatDate, pick } from '@/lib/formatters'
import type { ReviewStatus } from '@/lib/types'

export default function ReviewsPage() {
  const { t } = useTranslation()
  const lang = useLang()
  const qc = useQueryClient()
  useDocumentMeta(t('admin.nav.reviews'))
  const [status, setStatus] = useState<ReviewStatus>('pending')
  const all = useQuery({
    queryKey: ['admin', 'reviews', 'all'],
    queryFn: () => api.admin.reviews('all'),
  })
  const list = useQuery({
    queryKey: ['admin', 'reviews', status],
    queryFn: () => api.admin.reviews(status),
  })
  const set = useMutation({
    mutationFn: ({ id, s }: { id: string; s: ReviewStatus }) => api.admin.setReviewStatus(id, s),
    onSuccess: () => {
      toast.success(t('admin.reviews.updated'))
      void qc.invalidateQueries({ queryKey: ['admin'] })
      void qc.invalidateQueries({ queryKey: ['reviews'] })
    },
  })
  const count = (s: ReviewStatus) => all.data?.filter((r) => r.status === s).length
  return (
    <div className="flex flex-col gap-4">
      <FilterTabs
        label={t('admin.nav.reviews')}
        value={status}
        onChange={setStatus}
        options={(['pending', 'approved', 'rejected'] as ReviewStatus[]).map((s) => ({
          value: s,
          label: t(`admin.reviews.${s}`),
          count: count(s),
        }))}
      />
      <Panel className="p-0 sm:p-0">
        {list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : list.data?.length === 0 ? (
          <EmptyState icon={<MessageSquare aria-hidden />} title={t('admin.reviews.empty')} />
        ) : (
          <ul className="divide-y divide-line">
            {list.isLoading &&
              Array.from({ length: 5 }, (_, i) => (
                <li key={i} className="p-5">
                  <Skeleton className="h-16" />
                </li>
              ))}
            {list.data?.map((r) => (
              <li key={r.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:p-5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold">{r.authorName}</span>
                    <Stars value={r.rating} />
                    <span className="text-caption text-muted">{formatDate(r.createdAt, lang)}</span>
                    {!api.features.reviewPhotos ? null : r.verifiedBuyer ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-mint-50 px-2 py-0.5 text-caption font-medium text-mint-700">
                        <BadgeCheck className="size-3.5" aria-hidden />
                        {t('product.verified')}
                      </span>
                    ) : (
                      <span className="rounded-full bg-mist px-2 py-0.5 text-caption text-muted">
                        {t('admin.reviews.unverified')}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-muted">{pick(r.product?.title, lang)}</p>
                  <p className="mt-2 max-w-prose" dir="auto">
                    {r.comment}
                  </p>
                  {!!r.photos?.length && (
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {r.photos.map((url, i) => (
                        <li key={url}>
                          <Img
                            src={url}
                            alt={t('reviewForm.photoAlt', { name: r.authorName, n: i + 1 })}
                            sizes="80px"
                            wrapperClassName="size-20 rounded-xl"
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  {r.status !== 'approved' && (
                    <Button
                      size="sm"
                      variant="whatsapp"
                      icon={<Check className="size-4" aria-hidden />}
                      onClick={() => set.mutate({ id: r.id, s: 'approved' })}
                    >
                      {t('admin.reviews.approve')}
                    </Button>
                  )}
                  {r.status !== 'rejected' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<X className="size-4" aria-hidden />}
                      onClick={() => set.mutate({ id: r.id, s: 'rejected' })}
                    >
                      {t('admin.reviews.reject')}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
