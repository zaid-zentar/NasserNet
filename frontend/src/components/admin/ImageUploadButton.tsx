import { ImagePlus } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/Button'
import { api, errorMessage } from '@/lib/api'

/** Uploads one picture and hands back its address. */
export function ImageUploadButton({
  onUploaded,
  onBusy,
}: {
  onUploaded: (url: string) => void
  onBusy: (busy: boolean) => void
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')

  const onFile = async (file: File | undefined) => {
    if (input.current) input.current.value = ''
    if (!file) return
    setError('')
    setProgress(0)
    onBusy(true)
    try {
      onUploaded(await api.admin.uploadImage(file, setProgress))
    } catch (e) {
      setError(t('admin.form.errors.uploadFailed', { name: file.name, reason: errorMessage(t, e) }))
    } finally {
      setProgress(null)
      onBusy(false)
    }
  }

  return (
    <div>
      <Button
        variant="secondary"
        disabled={progress !== null}
        icon={<ImagePlus className="size-4" aria-hidden />}
        onClick={() => input.current?.click()}
      >
        {progress === null
          ? t('admin.form.uploadOne')
          : `${t('admin.form.uploading')} ${Math.round(progress * 100)}%`}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="single-image-input"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      {error && (
        <p role="alert" className="mt-1 text-caption font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
