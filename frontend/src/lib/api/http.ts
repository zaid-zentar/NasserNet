/**
 * The one axios instance every backend call goes through.
 *
 * - `baseURL` is `VITE_API_URL` (e.g. `http://localhost:8000/api/v1`), 15 s timeout.
 * - Requests to `/admin/*` carry `Authorization: Bearer <Firebase ID token>`; the
 *   token comes from the provider registered by the AuthProvider.
 * - A 401 on an admin route retries once with a freshly refreshed token, then
 *   calls the registered `onUnauthorized` (sign out + redirect to the login).
 * - A network error (no answer at all) on a GET is retried once. Other methods
 *   are never retried: a POST that reached the server could be applied twice.
 * - Every failure becomes an {@link ApiError} with a `reason` the UI translates.
 */
import axios, { AxiosError, type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios'

import { API_URL } from '@/lib/env'

import { ApiError, type ApiErrorCode, type ApiErrorReason } from './types'

export const REQUEST_TIMEOUT_MS = 15_000

export const http = axios.create({
  baseURL: API_URL.replace(/\/+$/, ''),
  timeout: REQUEST_TIMEOUT_MS,
  headers: { Accept: 'application/json' },
})

// ---------------------------------------------------------------------------
// Admin token
// ---------------------------------------------------------------------------

/** Returns the signed-in admin's ID token (refreshed when `force`), or null. */
export type TokenProvider = (force: boolean) => Promise<string | null>

let tokenProvider: TokenProvider | null = null
let onUnauthorized: (() => void) | null = null

/** Called once by the AuthProvider. Returns a function that unregisters both. */
export function setAuthHandlers(handlers: {
  getToken: TokenProvider
  onUnauthorized: () => void
}): () => void {
  tokenProvider = handlers.getToken
  onUnauthorized = handlers.onUnauthorized
  return () => {
    if (tokenProvider === handlers.getToken) tokenProvider = null
    if (onUnauthorized === handlers.onUnauthorized) onUnauthorized = null
  }
}

export const isAdminPath = (url: string | undefined) => !!url && /^\/?admin(\/|$|\?)/.test(url)

interface RetryState {
  /** Set after the one network retry of a GET. */
  _networkRetried?: boolean
  /** Set after the one retry with a refreshed token. */
  _tokenRefreshed?: boolean
}
type Config = InternalAxiosRequestConfig & RetryState

http.interceptors.request.use(async (config: Config) => {
  // A retry with a refreshed token keeps that token.
  if (isAdminPath(config.url) && !config._tokenRefreshed) {
    const token = tokenProvider ? await tokenProvider(false) : null
    if (!token) throw new ApiError('unauthorized', 'no_session', { reason: 'unauthorized' })
    config.headers.set('Authorization', `Bearer ${token}`)
  }
  return config
})

http.interceptors.response.use(undefined, async (error: unknown) => {
  if (error instanceof ApiError) throw error
  if (!axios.isAxiosError(error)) throw toApiError(error)
  const config = error.config as Config | undefined

  if (
    config &&
    isNetworkFailure(error) &&
    (config.method ?? 'get').toLowerCase() === 'get' &&
    !config._networkRetried
  ) {
    config._networkRetried = true
    return http.request(config)
  }

  if (config && error.response?.status === 401 && isAdminPath(config.url)) {
    if (!config._tokenRefreshed && tokenProvider) {
      config._tokenRefreshed = true
      const token = await tokenProvider(true).catch(() => null)
      if (token) {
        config.headers.set('Authorization', `Bearer ${token}`)
        return http.request(config)
      }
    }
    onUnauthorized?.()
  }
  throw toApiError(error)
})

// ---------------------------------------------------------------------------
// Error normalization
// ---------------------------------------------------------------------------

/** The backend's envelope: `{ error: { code, message, details }, request_id }`. */
interface ErrorBody {
  error?: { code?: string; message?: string; details?: unknown }
}

/** No answer from the server: offline, DNS, refused connection, CORS. */
function isNetworkFailure(error: AxiosError): boolean {
  return !error.response && error.code === AxiosError.ERR_NETWORK
}

const BY_BACKEND_CODE: Record<string, [ApiErrorCode, ApiErrorReason]> = {
  out_of_stock: ['invalid', 'out_of_stock'],
  duplicate_order: ['invalid', 'duplicate_order'],
  product_unavailable: ['invalid', 'product_unavailable'],
  too_many_requests: ['invalid', 'too_many_requests'],
  not_found: ['not_found', 'not_found'],
  unauthorized: ['unauthorized', 'unauthorized'],
  forbidden: ['unauthorized', 'forbidden'],
  conflict: ['invalid', 'conflict'],
  already_blacklisted: ['invalid', 'conflict'],
  bad_request: ['invalid', 'validation'],
  payload_too_large: ['invalid', 'validation'],
  method_not_allowed: ['unavailable', 'not_supported'],
  service_unavailable: ['unavailable', 'server_unavailable'],
  not_ready: ['unavailable', 'server_unavailable'],
  internal_server_error: ['unavailable', 'server_unavailable'],
}

/** A 422 whose failing field is a phone number. */
function isPhoneError(details: unknown): boolean {
  return (
    Array.isArray(details) &&
    details.some(
      (d) =>
        typeof d === 'object' &&
        d !== null &&
        /phone/i.test(String((d as { field?: unknown }).field)),
    )
  )
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  if (!axios.isAxiosError(error)) {
    return new ApiError('unavailable', 'unknown', { reason: 'unknown' })
  }
  if (axios.isCancel(error)) return new ApiError('unavailable', 'cancelled', { reason: 'unknown' })

  const response = error.response
  if (!response) {
    const timedOut = error.code === AxiosError.ECONNABORTED || error.code === AxiosError.ETIMEDOUT
    return new ApiError('unavailable', timedOut ? 'timeout' : 'network', {
      reason: timedOut ? 'timeout' : 'network',
    })
  }

  const status = response.status
  const body = (typeof response.data === 'object' ? response.data : null) as ErrorBody | null
  const backendCode = body?.error?.code
  const details = body?.error?.details
  const extra = { status, details }

  if (backendCode === 'validation_error') {
    return new ApiError('invalid', backendCode, {
      ...extra,
      reason: isPhoneError(details) ? 'invalid_phone' : 'validation',
    })
  }
  // FastAPI answers an unknown route with a bare "Not Found": the endpoint does
  // not exist on this backend, which is not the same as a missing record.
  if (status === 404 && (!backendCode || body?.error?.message === 'Not Found')) {
    return new ApiError('unavailable', 'not_supported', { ...extra, reason: 'not_supported' })
  }
  const mapped = backendCode ? BY_BACKEND_CODE[backendCode] : undefined
  if (mapped) return new ApiError(mapped[0], backendCode, { ...extra, reason: mapped[1] })

  if (status === 401) return new ApiError('unauthorized', 'unauthorized', extra)
  if (status === 403)
    return new ApiError('unauthorized', 'forbidden', { ...extra, reason: 'forbidden' })
  if (status === 404) return new ApiError('not_found', 'not_found', extra)
  if (status === 429)
    return new ApiError('invalid', 'too_many_requests', { ...extra, reason: 'too_many_requests' })
  if (status >= 500) return new ApiError('unavailable', 'server', extra)
  return new ApiError('invalid', backendCode ?? 'invalid', { ...extra, reason: 'unknown' })
}

/** Typed helpers: the JSON body or an ApiError. */
export async function get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  return (await http.get<T>(url, config)).data
}

export async function send<T>(
  method: 'post' | 'put' | 'patch' | 'delete',
  url: string,
  body?: unknown,
  config?: AxiosRequestConfig,
): Promise<T> {
  return (await http.request<T>({ ...config, method, url, data: body })).data
}
