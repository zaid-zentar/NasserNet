import { createStore } from './createStore'

type Panel = 'cart' | 'categories' | 'search' | 'cookies' | null

const store = createStore<{ panel: Panel }>({ panel: null })

export const ui = {
  open: (panel: Exclude<Panel, null>) => store.set({ panel }),
  close: () => store.set({ panel: null }),
}
export const usePanel = () => store.useStore((s) => s.panel)
