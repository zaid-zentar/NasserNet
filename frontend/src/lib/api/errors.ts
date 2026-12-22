import type { TFunction } from 'i18next'

import { ApiError, type ApiErrorReason } from './types'

/** The translation key of an error's friendly message (`errors.reason.*`). */
export function errorKey(error: unknown): `errors.reason.${ApiErrorReason}` {
  const reason: ApiErrorReason = error instanceof ApiError ? error.reason : 'unknown'
  return `errors.reason.${reason}`
}

/**
 * A friendly, translated message for any failed call. Never shows the
 * backend's own message, which is English and may describe internals.
 */
export function errorMessage(t: TFunction, error: unknown): string {
  return t(errorKey(error))
}
