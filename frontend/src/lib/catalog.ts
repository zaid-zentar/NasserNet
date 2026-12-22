/**
 * Catalog filtering, sorting and paging done in the browser.
 *
 * The backend's `GET /products` only filters by category or featured and pages
 * by cursor, so the storefront loads the active catalog once and applies the
 * shop filters (search, price, sale, stock, rating) here. The dev mock layer
 * uses the same helpers so both behave alike.
 */
import type { ProductPage, ProductQuery } from '@/lib/api/types'
import type { Category, Product } from '@/lib/types'

export const normalizeText = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

export function matchesQuery(p: Product, q: string): boolean {
  const needle = normalizeText(q.trim())
  if (!needle) return true
  const hay = normalizeText([p.title.fr, p.title.en, p.title.ar, p.slug].join(' '))
  return needle.split(/\s+/).every((w) => hay.includes(w))
}

export function filterProducts(
  products: Product[],
  categories: Category[],
  q: ProductQuery,
  withPrice: boolean,
): Product[] {
  let list = products.filter((p) => p.isActive)
  if (q.category) {
    const cat = categories.find((c) => c.slug === q.category)
    list = list.filter((p) => p.categoryId === cat?.id)
  }
  if (q.q) list = list.filter((p) => matchesQuery(p, q.q!))
  if (q.onSale) list = list.filter((p) => p.discountPercent > 0)
  if (q.inStock) list = list.filter((p) => p.stock > 0)
  if (q.minRating) list = list.filter((p) => p.ratingAvg >= q.minRating!)
  if (withPrice) {
    if (q.minPrice != null) list = list.filter((p) => p.priceAfter >= q.minPrice!)
    if (q.maxPrice != null) list = list.filter((p) => p.priceAfter <= q.maxPrice!)
  }
  return list
}

export function sortProducts(list: Product[], sort: ProductQuery['sort']): Product[] {
  const out = [...list]
  switch (sort) {
    case 'price_asc':
      return out.sort((a, b) => a.priceAfter - b.priceAfter)
    case 'price_desc':
      return out.sort((a, b) => b.priceAfter - a.priceAfter)
    case 'best_selling':
      return out.sort((a, b) => b.soldCount - a.soldCount)
    default:
      return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
}

/** One shop page: filters, price range, sort and page applied to the whole catalog. */
export function queryCatalog(
  products: Product[],
  categories: Category[],
  q: ProductQuery,
): ProductPage {
  const base = filterProducts(products, categories, q, false)
  const prices = base.map((p) => p.priceAfter)
  const priceRange: [number, number] = prices.length
    ? [Math.min(...prices), Math.max(...prices)]
    : [0, 0]
  let list = sortProducts(filterProducts(products, categories, q, true), q.sort)
  if (q.featuredFirst)
    list = [...list.filter((p) => p.isFeatured), ...list.filter((p) => !p.isFeatured)]
  const pageSize = q.pageSize ?? 12
  const pageCount = Math.max(1, Math.ceil(list.length / pageSize))
  const page = Math.min(Math.max(1, q.page ?? 1), pageCount)
  return {
    items: list.slice((page - 1) * pageSize, page * pageSize),
    total: list.length,
    page,
    pageCount,
    priceRange,
  }
}

/** Same category first, then best sellers from elsewhere. */
export function relatedProducts(all: Product[], product: Product, limit = 8): Product[] {
  const active = all.filter((p) => p.isActive && p.id !== product.id)
  const same = active.filter((p) => p.categoryId === product.categoryId)
  const others = active
    .filter((p) => p.categoryId !== product.categoryId)
    .sort((a, b) => b.soldCount - a.soldCount)
  return [...same, ...others].slice(0, limit)
}

export function suggest(products: Product[], categories: Category[], q: string) {
  const needle = normalizeText(q.trim())
  if (!needle) return { products: [], categories: [] }
  return {
    products: products.filter((p) => p.isActive && matchesQuery(p, q)).slice(0, 5),
    categories: categories
      .filter((c) => normalizeText([c.name.fr, c.name.en, c.name.ar].join(' ')).includes(needle))
      .slice(0, 3),
  }
}
