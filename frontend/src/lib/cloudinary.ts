/**
 * Cloudinary delivery helpers.
 *
 * Product photos uploaded later through the admin are stored as Cloudinary
 * URLs (`https://res.cloudinary.com/<cloud>/image/upload/<id>`). These helpers
 * insert a transformation segment so every photo is served with automatic
 * format (AVIF/WebP), automatic quality and a bounded width, matching the
 * optimisation of the bundled artwork.
 */
const UPLOAD_SEGMENT = '/image/upload/'

export const PRODUCT_WIDTHS = [320, 640, 960] as const

export function isCloudinaryUrl(url: string): boolean {
  return url.includes('res.cloudinary.com') && url.includes(UPLOAD_SEGMENT)
}

export interface CloudinaryOptions {
  width?: number
  /** Width / height, e.g. 0.8 for 4:5. Crops with gravity auto when set. */
  aspect?: number
}

export function cloudinaryUrl(url: string, { width, aspect }: CloudinaryOptions = {}): string {
  if (!isCloudinaryUrl(url)) return url
  const parts = ['f_auto', 'q_auto', 'dpr_1']
  if (width) parts.push(`w_${width}`)
  if (aspect) parts.push(`ar_${aspect.toFixed(3)}`, 'c_fill', 'g_auto')
  else parts.push('c_limit')
  const [head, tail] = url.split(UPLOAD_SEGMENT) as [string, string]
  return `${head}${UPLOAD_SEGMENT}${parts.join(',')}/${tail}`
}

export function cloudinarySrcSet(
  url: string,
  widths: readonly number[] = PRODUCT_WIDTHS,
  aspect?: number,
): string {
  return widths.map((w) => `${cloudinaryUrl(url, { width: w, aspect })} ${w}w`).join(', ')
}

/** Tiny blurred version used as a placeholder while the real image loads. */
export function cloudinaryPlaceholder(url: string): string {
  if (!isCloudinaryUrl(url)) return ''
  const [head, tail] = url.split(UPLOAD_SEGMENT) as [string, string]
  return `${head}${UPLOAD_SEGMENT}f_auto,q_10,w_24,e_blur:800/${tail}`
}
