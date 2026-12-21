import { Heart } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ProductCard, ProductCardSkeleton, ProductGrid } from '@/components/product/ProductCard'
import { RecentlyViewed } from '@/components/product/RecentlyViewed'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useProductsByIds } from '@/hooks/queries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { wishlist } from '@/store/listStore'

export default function WishlistPage() {
  const { t } = useTranslation()
  useDocumentMeta(t('wishlist.title'))
  const ids = wishlist.useIds()
  const { data, isLoading, isError, error, refetch } = useProductsByIds(ids)
  // Keep the saved order and drop products that no longer exist.
  const products = ids
    .map((id) => data?.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => !!p && p.isActive)

  return (
    <Container className="pt-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-h1">{t('wishlist.title')}</h1>
          <p className="mt-2 text-muted">{t('wishlist.text')}</p>
        </div>
        {ids.length > 0 && (
          <Button variant="ghost" onClick={() => wishlist.clear()}>
            {t('wishlist.clear')}
          </Button>
        )}
      </div>

      {ids.length === 0 ? (
        <EmptyState
          className="py-20"
          icon={<Heart aria-hidden />}
          title={t('wishlist.emptyTitle')}
          text={t('wishlist.emptyText')}
          action={
            <ButtonLink to="/shop" size="lg">
              {t('cart.startShopping')}
            </ButtonLink>
          }
        />
      ) : isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <ProductGrid className="mt-8">
          {isLoading
            ? ids.map((id) => <ProductCardSkeleton key={id} />)
            : products.map((p) => <ProductCard key={p.id} product={p} />)}
        </ProductGrid>
      )}

      <RecentlyViewed className="mt-20" />
    </Container>
  )
}
