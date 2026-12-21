import { Heart } from 'lucide-react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'
import { wishlist } from '@/store/listStore'

/** Heart toggle that saves a product to the on-device wishlist. */
export function WishlistButton({
  productId,
  name,
  variant = 'icon',
  className,
}: {
  productId: string
  name: string
  variant?: 'icon' | 'pill'
  className?: string
}) {
  const { t } = useTranslation()
  const saved = wishlist.useHas(productId)
  const toggle = () => {
    const added = wishlist.toggle(productId)
    toast.success(added ? t('wishlist.added') : t('wishlist.removed'), { id: 'wishlist' })
  }
  const label = saved ? t('wishlist.remove', { name }) : t('wishlist.add', { name })
  const icon = (
    <Heart
      className={cn('size-5 transition-colors', saved && 'fill-sale-500 text-sale-500')}
      strokeWidth={1.5}
      aria-hidden
    />
  )
  if (variant === 'pill')
    return (
      <button
        type="button"
        aria-pressed={saved}
        aria-label={label}
        onClick={toggle}
        className={cn(
          'inline-flex h-11 items-center justify-center gap-2 rounded-full border border-line-strong px-4 text-sm font-medium text-ink transition-[background-color,border-color] hover:border-ink hover:bg-paper-2',
          className,
        )}
      >
        {icon}
        {saved ? t('wishlist.saved') : t('wishlist.save')}
      </button>
    )
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={label}
      onClick={toggle}
      className={cn(
        'z-10 grid size-10 place-items-center rounded-full bg-surface/90 text-ink shadow-xs transition-[background-color,transform] hover:bg-surface active:scale-90',
        className,
      )}
    >
      {icon}
    </button>
  )
}
