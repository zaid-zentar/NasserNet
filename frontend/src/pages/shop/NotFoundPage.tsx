import { useTranslation } from 'react-i18next'

import { SearchBar } from '@/components/layout/SearchBar'
import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { useDocumentMeta } from '@/hooks/useDocumentTitle'

export default function NotFoundPage() {
  const { t } = useTranslation()
  useDocumentMeta(t('notFound.title'))
  return (
    <Container className="flex max-w-xl flex-col items-center py-16 text-center sm:py-24">
      <div className="khatam grid size-40 place-items-center bg-brand-50">
        <span
          className="tabular font-display text-[3.25rem] font-extrabold text-brand-600"
          dir="ltr"
        >
          404
        </span>
      </div>
      <h1 className="mt-8 font-display text-h1 font-bold tracking-tight">{t('notFound.title')}</h1>
      <p className="mt-3 text-muted">{t('notFound.text')}</p>
      <SearchBar className="mt-8 w-full text-start" />
      <ButtonLink to="/" variant="secondary" size="lg" className="mt-6">
        {t('notFound.home')}
      </ButtonLink>
    </Container>
  )
}
