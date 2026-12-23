import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { Clock, Mail, MessageCircle } from 'lucide-react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { whatsappLink } from '@/lib/whatsapp'
import { Button } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { useSettings } from '@/hooks/queries'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'
import { api } from '@/lib/api'
import { normalizeMoroccanPhone } from '@/lib/formatters'

const schema = z.object({
  name: z.string().trim().min(2),
  phone: z.string().refine((v) => normalizeMoroccanPhone(v) !== null),
  message: z.string().trim().min(10),
})
type Values = z.infer<typeof schema>

export default function ContactPage() {
  const { t } = useTranslation()
  const { data: settings } = useSettings()
  useDocumentMeta(t('contact.title'))
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), mode: 'onTouched' })
  const send = useMutation({
    mutationFn: (v: Values) => api.sendContact(v),
    onSuccess: () => {
      toast.success(t('contact.sent'))
      reset()
    },
  })
  const err = (k: keyof Values) => (errors[k] ? t(`contact.errors.${k}`) : undefined)

  return (
    <Container className="py-10 sm:py-14">
      <h1 className="font-display text-h1">{t('contact.title')}</h1>
      <p className="mt-3 max-w-xl text-lg text-muted">{t('contact.lead')}</p>
      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <div className="flex flex-col gap-3">
          <a
            href={whatsappLink(settings?.whatsappNumber)}
            target="_blank"
            rel="noreferrer"
            className="group flex items-center gap-4 rounded-3xl bg-mint-600 p-6 text-white hover:bg-mint-700"
          >
            <MessageCircle className="size-8 shrink-0" aria-hidden />
            <span>
              <span className="block font-display text-h3">{t('common.chatOnWhatsapp')}</span>
              <span className="tabular block text-white/85" dir="ltr">
                {settings?.whatsappNumber}
              </span>
            </span>
          </a>
          <div className="flex items-center gap-4 rounded-3xl bg-mist p-6">
            <Clock className="size-6 shrink-0 text-brand-600" aria-hidden />
            <span className="font-medium">{t('contact.hours')}</span>
          </div>
          {settings?.business.email && (
            <a
              href={`mailto:${settings.business.email}`}
              className="flex items-center gap-4 rounded-3xl bg-mist p-6 hover:bg-line"
            >
              <Mail className="size-6 shrink-0 text-brand-600" aria-hidden />
              <span>
                <span className="block text-sm text-muted">{t('contact.email')}</span>
                <span className="font-medium">{settings.business.email}</span>
              </span>
            </a>
          )}
        </div>
        {/* The contact form needs a backend route that does not exist yet: WhatsApp then. */}
        {api.features.contactForm && (
          <form
            onSubmit={handleSubmit((v) => send.mutate(v))}
            noValidate
            className="flex flex-col gap-4 rounded-3xl border border-line p-5 sm:p-7"
          >
            <h2 className="font-display text-h3">{t('contact.formTitle')}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('contact.name')} error={err('name')}>
                {(p) => <Input {...p} {...register('name')} autoComplete="name" />}
              </Field>
              <Field label={t('contact.phone')} error={err('phone')}>
                {(p) => (
                  <Input
                    {...p}
                    {...register('phone')}
                    type="tel"
                    inputMode="tel"
                    dir="ltr"
                    autoComplete="tel"
                  />
                )}
              </Field>
            </div>
            <Field label={t('contact.message')} error={err('message')}>
              {(p) => <Textarea {...p} {...register('message')} rows={5} />}
            </Field>
            <Button type="submit" size="lg" loading={send.isPending} className="self-start">
              {send.isPending ? t('contact.sending') : t('contact.send')}
            </Button>
          </form>
        )}
      </div>
    </Container>
  )
}
