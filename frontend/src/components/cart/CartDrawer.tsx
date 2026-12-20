import { Banknote, ShoppingBag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { Button, ButtonLink } from '@/components/ui/Button'
import { Sheet } from '@/components/ui/Sheet'
import { EmptyState } from '@/components/ui/States'
import { useCartCount, useCartLines, useCartSubtotal } from '@/store/cartStore'
import { ui, usePanel } from '@/store/uiStore'

import { CartLineItem } from './CartLineItem'
import { FreeDeliveryProgress, TotalsTable } from './Summary'

export function CartDrawer() {
  const { t } = useTranslation()
  const open = usePanel() === 'cart'
  const lines = useCartLines()
  const count = useCartCount()
  const subtotal = useCartSubtotal()
  const navigate = useNavigate()

  return (
    <Sheet
      open={open}
      onClose={ui.close}
      title={
        <span className="flex items-baseline gap-2">
          {t('cart.title')}
          {count > 0 && (
            <span className="text-sm font-medium text-muted">{t('cart.count', { count })}</span>
          )}
        </span>
      }
      footer={
        lines.length > 0 && (
          <div className="flex flex-col gap-3">
            <TotalsTable subtotal={subtotal} />
            <Button
              size="xl"
              block
              data-autofocus
              onClick={() => {
                ui.close()
                navigate('/checkout')
              }}
            >
              {t('cart.checkout')}
            </Button>
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 text-caption text-mint-700">
                <Banknote className="size-4" aria-hidden />
                {t('cart.codNote')}
              </p>
              <ButtonLink to="/cart" variant="ghost" size="sm" onClick={ui.close}>
                {t('cart.viewCart')}
              </ButtonLink>
            </div>
          </div>
        )
      }
    >
      {lines.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag aria-hidden />}
          title={t('cart.emptyTitle')}
          text={t('cart.emptyText')}
          action={
            <ButtonLink to="/shop" onClick={ui.close} data-autofocus>
              {t('cart.startShopping')}
            </ButtonLink>
          }
        />
      ) : (
        <div className="px-5 pt-4">
          <FreeDeliveryProgress subtotal={subtotal} />
          <ul className="divide-y divide-line">
            {lines.map((l) => (
              <CartLineItem key={l.key} line={l} onNavigate={ui.close} />
            ))}
          </ul>
        </div>
      )}
    </Sheet>
  )
}
