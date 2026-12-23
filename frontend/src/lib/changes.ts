/** True when both values hold the same data; the order of object keys is ignored. */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => k in b && same(a[k as keyof typeof a], b[k as keyof typeof b]))
  )
}

/**
 * The fields of `next` that differ from `before`, for PATCH requests. Sending
 * only what the admin edited keeps a form opened a while ago from putting back
 * an old value, such as the stock before the orders placed since.
 */
export function changedFields<T extends object>(before: object, next: T): Partial<T> {
  const old = before as Record<string, unknown>
  return Object.fromEntries(
    Object.entries(next).filter(([key, value]) => !same(old[key], value)),
  ) as Partial<T>
}
