import { describe, expect, it } from 'vitest'

import { queryCatalog } from '@/lib/catalog'
import { products } from '@/mocks/data'

describe('queryCatalog', () => {
  const [a, b, c] = products
  const list = [
    { ...a!, id: 'top', isActive: true, isFeatured: false, soldCount: 90 },
    { ...b!, id: 'picked', isActive: true, isFeatured: true, soldCount: 1 },
    { ...c!, id: 'second', isActive: true, isFeatured: false, soldCount: 50 },
  ]
  const ids = (featuredFirst: boolean) =>
    queryCatalog(list, [], { sort: 'best_selling', featuredFirst }).items.map((p) => p.id)

  it('puts featured products first only when asked, then keeps the sort', () => {
    expect(ids(true)).toEqual(['picked', 'top', 'second'])
    expect(ids(false)).toEqual(['top', 'second', 'picked'])
  })
})
