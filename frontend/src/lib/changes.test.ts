import { describe, expect, it } from 'vitest'

import { changedFields } from './changes'

describe('changedFields', () => {
  const before = {
    id: 'p1',
    stock: 4,
    title: { fr: 'Sac', en: 'Bag', ar: 'حقيبة' },
    images: ['https://res.cloudinary.com/a.jpg'],
    variants: [{ size: 'M', color: null }],
  }

  it('leaves out everything the admin did not touch, whatever the key order', () => {
    expect(
      changedFields(before, {
        stock: 4,
        title: { ar: 'حقيبة', en: 'Bag', fr: 'Sac' },
        images: ['https://res.cloudinary.com/a.jpg'],
        variants: [{ color: null, size: 'M' }],
      }),
    ).toEqual({})
  })

  it('keeps edited text, reordered images and new fields', () => {
    const title = { ...before.title, en: 'Handbag' }
    expect(changedFields(before, { stock: 4, title, images: [], isActive: false })).toEqual({
      title,
      images: [],
      isActive: false,
    })
  })
})
