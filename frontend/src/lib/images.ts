import manifest from '@/data/images.json'
import {
  cloudinaryPlaceholder,
  cloudinarySrcSet,
  cloudinaryUrl,
  isCloudinaryUrl,
} from '@/lib/cloudinary'

export interface ImageEntry {
  w: number
  h: number
  widths: number[]
  avif: boolean
  color: string
  blur: string
}

const entries = manifest as Record<string, ImageEntry>

/** Local images are referenced as `local:<key>`, e.g. `local:products/kaftan-zellige-1`. */
export const LOCAL_PREFIX = 'local:'

export interface ResolvedImage {
  src: string
  srcSet: string
  avifSrcSet?: string
  width: number
  height: number
  color: string
  blur: string
}

export function resolveImage(ref: string, aspect?: number): ResolvedImage {
  if (ref.startsWith(LOCAL_PREFIX)) {
    const key = ref.slice(LOCAL_PREFIX.length)
    const e = entries[key]
    if (!e) throw new Error(`Unknown local image: ${key}`)
    const path = (w: number, ext: string) => `/images/${key}-${w}.${ext}`
    return {
      src: path(e.widths[1] ?? e.w, 'webp'),
      srcSet: e.widths.map((w) => `${path(w, 'webp')} ${w}w`).join(', '),
      avifSrcSet: e.avif ? e.widths.map((w) => `${path(w, 'avif')} ${w}w`).join(', ') : undefined,
      width: e.w,
      height: e.h,
      color: e.color,
      blur: e.blur,
    }
  }
  const ratio = aspect ?? 0.8
  if (isCloudinaryUrl(ref)) {
    return {
      src: cloudinaryUrl(ref, { width: 640, aspect }),
      srcSet: cloudinarySrcSet(ref, undefined, aspect),
      width: 960,
      height: Math.round(960 / ratio),
      color: '#eef0f6',
      blur: cloudinaryPlaceholder(ref),
    }
  }
  return {
    src: ref,
    srcSet: '',
    width: 960,
    height: Math.round(960 / ratio),
    color: '#eef0f6',
    blur: '',
  }
}
