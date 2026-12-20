import { ShoppingBag } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CartLineItem } from '@/components/cart/CartLineItem'
import { FreeDeliveryProgress, TotalsTable } from '@/components/cart/Summary'
import { TrustBar } from '@/components/layout/TrustBar'
import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { EmptyState } from '@/components/ui/States'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { useCartCount, useCartLines, useCartSubtotal } from '@/store/cartStore'

export default function CartPage() {
  const { t } = useTranslation()
  const lines = useCartLines()
  const count = useCartCount()
  const subtotal = useCartSubtotal()
  useDocumentMeta(t('cart.title'))

  if (lines.length === 0)
    return (
      <EmptyState
        className="py-24"
        icon={<ShoppingBag aria-hidden />}
        title={t('cart.emptyTitle')}
        text={t('cart.emptyText')}
        action={
          <ButtonLink to="/shop" size="lg">
            {t('cart.startShopping')}
          </ButtonLink>
        }
      />
    )

  return (
    <Container className="pt-6 pb-8">
      <h1 className="font-display text-h1 font-bold tracking-tight">
        {t('cart.title')}{' '}
        <span className="text-h3 font-medium text-muted">({t('cart.count', { count })})</span>
      </h1>
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <ul className="divide-y divide-line border-y border-line">
          {lines.map((l) => (
            <CartLineItem key={l.key} line={l} className="sm:py-5" />
          ))}
        </ul>
        <aside className="lg:sticky lg:top-40 lg:self-start">
          <div className="flex flex-col gap-4 rounded-3xl border border-line p-5 shadow-card">
            <FreeDeliveryProgress subtotal={subtotal} />
            <TotalsTable subtotal={subtotal} />
            <ButtonLink to="/checkout" size="xl" block>
              {t('cart.checkout')}
            </ButtonLink>
            <p className="text-center text-sm text-mint-700">{t('cart.codNote')}</p>
            <ButtonLink to="/shop" variant="ghost" block>
              {t('cart.continue')}
            </ButtonLink>
          </div>
        </aside>
      </div>
      <TrustBar compact className="mt-10" />
    </Container>
  )
}
