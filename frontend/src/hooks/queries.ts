import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { api, type ProductQuery } from '@/lib/api'

export const useSettings = () =>
  useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings(), staleTime: 5 * 60_000 })

export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: () => api.getCategories(), staleTime: 5 * 60_000 })

export const useProducts = (q: ProductQuery) =>
  useQuery({
    queryKey: ['products', q],
    queryFn: () => api.getProducts(q),
    placeholderData: keepPreviousData,
  })

export const useProduct = (slug: string) =>
  useQuery({ queryKey: ['product', slug], queryFn: () => api.getProduct(slug), retry: false })

/** Products by ID in the given order; unknown or removed IDs are skipped. */
export const useProductsByIds = (ids: string[]) =>
  useQuery({
    queryKey: ['products-by-ids', ids],
    queryFn: () => api.getProductsByIds(ids),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
  })

export const useReviews = (productId: string | undefined) =>
  useQuery({
    queryKey: ['reviews', productId],
    queryFn: () => api.getReviews(productId!),
    enabled: !!productId,
  })
