import { useState, type ImgHTMLAttributes } from 'react'

import { resolveImage } from '@/lib/images'
import { cn } from '@/lib/utils'

interface ImgProps extends Omit<
  ImgHTMLAttributes<HTMLImageElement>,
  'src' | 'srcSet' | 'width' | 'height'
> {
  src: string
  alt: string
  /** The `sizes` attribute: how wide the image renders at each breakpoint. */
  sizes: string
  /** Width / height used for remote images and the placeholder box. */
  aspect?: number
  priority?: boolean
  fit?: 'cover' | 'contain'
  wrapperClassName?: string
}

/**
 * Responsive image: AVIF/WebP srcset, intrinsic width/height (no layout
 * shift), blurred dominant-colour placeholder, lazy unless `priority`.
 */
export function Img({
  src,
  alt,
  sizes,
  aspect,
  priority,
  fit = 'cover',
  className,
  wrapperClassName,
  ...rest
}: ImgProps) {
  const r = resolveImage(src, aspect)
  const [loaded, setLoaded] = useState(false)
  return (
    <span
      className={cn('relative block overflow-hidden', wrapperClassName)}
      style={{
        backgroundColor: fit === 'cover' ? r.color : undefined,
        backgroundImage: !loaded && r.blur && fit === 'cover' ? `url(${r.blur})` : undefined,
        backgroundSize: 'cover',
      }}
    >
      <picture>
        {r.avifSrcSet && <source type="image/avif" srcSet={r.avifSrcSet} sizes={sizes} />}
        <img
          src={r.src}
          srcSet={r.srcSet || undefined}
          sizes={r.srcSet ? sizes : undefined}
          width={r.width}
          height={r.height}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding={priority ? 'sync' : 'async'}
          fetchPriority={priority ? 'high' : undefined}
          onLoad={() => setLoaded(true)}
          className={cn(
            'h-full w-full transition-opacity duration-300',
            fit === 'cover' ? 'object-cover' : 'object-contain',
            loaded || priority ? 'opacity-100' : 'opacity-0',
            className,
          )}
          {...rest}
        />
      </picture>
    </span>
  )
}
