import { useTranslation } from 'react-i18next'

import { SectionHeader } from '@/components/ui/Container'
import { useProductsByIds } from '@/hooks/queries'
import { recentlyViewed } from '@/store/listStore'

import { ProductRail } from './ProductRail'

/** Rail of the product pages this visitor opened, newest first. Hidden when empty. */
export function RecentlyViewed({
  excludeId,
  className,
}: {
  excludeId?: string
  className?: string
}) {
  const { t } = useTranslation()
  const ids = recentlyViewed.useIds().filter((id) => id !== excludeId)
  const { data, isLoading } = useProductsByIds(ids)
  const products = data?.filter((p) => p.isActive && p.id !== excludeId)
  if (ids.length === 0 || (!isLoading && !products?.length)) return null
  return (
    <section aria-labelledby="recent-title" className={className}>
      <SectionHeader id="recent-title" title={t('recent.title')} />
      <ProductRail products={products} loading={isLoading} label={t('recent.title')} />
    </section>
  )
}
