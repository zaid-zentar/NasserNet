import { describe, expect, it } from 'vitest'

import { cloudinarySrcSet, cloudinaryUrl } from '@/lib/cloudinary'
import { formatPrice, normalizeMoroccanPhone } from '@/lib/formatters'
import { resolveImage } from '@/lib/images'

describe('formatters', () => {
  it('formats MAD with Western digits in every language', () => {
    expect(formatPrice(649, 'en')).toBe('649 MAD')
    expect(formatPrice(649, 'ar')).toBe('649 درهم')
  })
  it('normalises Moroccan mobile numbers', () => {
    expect(normalizeMoroccanPhone('06 12 34 56 78')).toBe('0612345678')
    expect(normalizeMoroccanPhone('+212712345678')).toBe('0712345678')
    expect(normalizeMoroccanPhone('0412345678')).toBeNull()
    expect(normalizeMoroccanPhone('123')).toBeNull()
  })
})

describe('cloudinary', () => {
  const url = 'https://res.cloudinary.com/demo/image/upload/v1/products/kaftan.jpg'
  it('adds f_auto, q_auto and a width', () => {
    expect(cloudinaryUrl(url, { width: 640 })).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,dpr_1,w_640,c_limit/v1/products/kaftan.jpg',
    )
  })
  it('crops to an aspect ratio with automatic gravity', () => {
    expect(cloudinaryUrl(url, { width: 320, aspect: 0.8 })).toContain(
      'w_320,ar_0.800,c_fill,g_auto',
    )
  })
  it('builds a three-width srcset', () => {
    expect(cloudinarySrcSet(url).split(', ')).toHaveLength(3)
  })
  it('leaves other URLs untouched', () => {
    expect(cloudinaryUrl('https://example.com/a.jpg', { width: 100 })).toBe(
      'https://example.com/a.jpg',
    )
  })
})

describe('local images', () => {
  it('resolves manifest entries to a webp srcset with intrinsic size', () => {
    const r = resolveImage('local:products/kaftan-zellige-1')
    expect(r.srcSet).toContain('/images/products/kaftan-zellige-1-320.webp 320w')
    expect(r.width).toBe(960)
    expect(r.height).toBe(1200)
    expect(r.blur.startsWith('data:image/webp;base64,')).toBe(true)
  })
  it('adds an AVIF source for hero images', () => {
    expect(resolveImage('local:hero/hero-fashion').avifSrcSet).toContain('.avif')
  })
})
