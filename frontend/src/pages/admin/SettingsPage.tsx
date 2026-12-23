import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { Panel } from '@/components/admin/Panel'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { Skeleton } from '@/components/ui/Skeleton'
import { ErrorState } from '@/components/ui/States'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { api, errorMessage } from '@/lib/api'
import type { BusinessInfo, Settings, SocialLinks } from '@/lib/types'

export default function SettingsPage() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  useDocumentMeta(t('admin.nav.settings'))
  // The saved document (GET /admin/settings), not the cached storefront copy.
  const query = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => api.admin.settings(),
  })
  const data = query.data
  const [s, setS] = useState<Settings | null>(null)
  const [source, setSource] = useState<Settings | undefined>(undefined)
  if (data !== source) {
    setSource(data)
    if (data) setS(structuredClone(data))
  }
  const save = useMutation({
    mutationFn: () => api.admin.updateSettings(s!),
    onSuccess: (next) => {
      qc.setQueryData(['settings'], next)
      qc.setQueryData(['admin', 'settings'], next)
      toast.success(t('admin.settings.saved'))
    },
    onError: (err) => toast.error(errorMessage(t, err)),
  })
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  if (!s) return <Skeleton className="h-96 w-full rounded-2xl" />

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
      className="mx-auto flex max-w-3xl flex-col gap-5"
    >
      <Panel title={t('admin.settings.store')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('admin.settings.storeName')}>
            {(p) => (
              <Input
                {...p}
                value={s.storeName}
                onChange={(e) => setS({ ...s, storeName: e.target.value })}
              />
            )}
          </Field>
          <Field label={t('admin.settings.whatsapp')}>
            {(p) => (
              <Input
                {...p}
                type="tel"
                dir="ltr"
                value={s.whatsappNumber}
                onChange={(e) => setS({ ...s, whatsappNumber: e.target.value })}
              />
            )}
          </Field>
        </div>
      </Panel>
      <Panel title={t('admin.settings.business')}>
        <p className="-mt-2 mb-4 text-sm text-muted">{t('admin.settings.businessHint')}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {(['legalName', 'email', 'address', 'ice', 'rc'] as (keyof BusinessInfo)[]).map((k) => (
            <Field key={k} label={t(`business.${k}`)}>
              {(p) => (
                <Input
                  {...p}
                  type={k === 'email' ? 'email' : 'text'}
                  dir={k === 'legalName' || k === 'address' ? 'auto' : 'ltr'}
                  pattern={k === 'ice' ? '[0-9]{15}' : undefined}
                  title={k === 'ice' ? t('business.iceHint') : undefined}
                  value={s.business[k]}
                  onChange={(e) =>
                    setS({ ...s, business: { ...s.business, [k]: e.target.value.trimStart() } })
                  }
                />
              )}
            </Field>
          ))}
        </div>
      </Panel>
      <Panel title={t('admin.settings.delivery')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('admin.settings.deliveryFee')}>
            {(p) => (
              <Input
                {...p}
                type="number"
                min={0}
                value={s.deliveryFee}
                onChange={(e) => setS({ ...s, deliveryFee: Number(e.target.value) })}
              />
            )}
          </Field>
          <Field label={t('admin.settings.threshold')}>
            {(p) => (
              <Input
                {...p}
                type="number"
                min={0}
                value={s.freeDeliveryThreshold}
                onChange={(e) => setS({ ...s, freeDeliveryThreshold: Number(e.target.value) })}
              />
            )}
          </Field>
        </div>
      </Panel>
      <Panel title={t('admin.settings.announcement')}>
        <p className="-mt-2 mb-4 text-sm text-muted">{t('admin.settings.announcementHint')}</p>
        <div className="flex flex-col gap-4">
          {(['fr', 'ar', 'en'] as const).map((l) => (
            <Field key={l} label={t(`lang.${l}`)}>
              {(p) => (
                <Input
                  {...p}
                  dir={l === 'ar' ? 'rtl' : 'ltr'}
                  value={s.announcementBanner[l]}
                  onChange={(e) =>
                    setS({
                      ...s,
                      announcementBanner: { ...s.announcementBanner, [l]: e.target.value },
                    })
                  }
                />
              )}
            </Field>
          ))}
        </div>
      </Panel>
      <Panel title={t('admin.settings.social')}>
        <div className="grid gap-4 sm:grid-cols-2">
          {(Object.keys(s.socialLinks) as (keyof SocialLinks)[]).map((k) => (
            <Field key={k} label={k.charAt(0).toUpperCase() + k.slice(1)}>
              {(p) => (
                <Input
                  {...p}
                  type="url"
                  dir="ltr"
                  placeholder="https://"
                  value={s.socialLinks[k] ?? ''}
                  onChange={(e) =>
                    setS({ ...s, socialLinks: { ...s.socialLinks, [k]: e.target.value || null } })
                  }
                />
              )}
            </Field>
          ))}
        </div>
      </Panel>
      <div className="sticky bottom-4 flex justify-end">
        <Button type="submit" size="lg" loading={save.isPending} className="shadow-lift">
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
