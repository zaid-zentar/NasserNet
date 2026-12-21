import { createStore } from './createStore'

/** A list of product IDs kept in localStorage (newest first, capped). */
export function createIdList(storageKey: string, max: number) {
  const load = (): string[] => {
    try {
      const raw = localStorage.getItem(storageKey)
      const list = raw ? (JSON.parse(raw) as unknown) : []
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  }
  const store = createStore<string[]>(typeof localStorage === 'undefined' ? [] : load())
  store.subscribe(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(store.get()))
    } catch {
      /* storage full or disabled: the list still works for this tab */
    }
  })
  return {
    add(id: string) {
      store.set((ids) => [id, ...ids.filter((x) => x !== id)].slice(0, max))
    },
    remove(id: string) {
      store.set((ids) => ids.filter((x) => x !== id))
    },
    toggle(id: string): boolean {
      const has = store.get().includes(id)
      if (has) this.remove(id)
      else this.add(id)
      return !has
    },
    clear() {
      store.set([])
    },
    get: store.get,
    useIds: () => store.useStore((s) => s),
    useHas: (id: string) => store.useStore((s) => s.includes(id)),
    useCount: () => store.useStore((s) => s.length),
  }
}

/** Products the visitor saved with the heart button. */
export const wishlist = createIdList('nn-wishlist-v1', 100)

/** Product pages the visitor opened, most recent first. */
export const recentlyViewed = createIdList('nn-recent-v1', 12)
