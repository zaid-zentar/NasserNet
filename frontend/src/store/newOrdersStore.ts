import type { NewOrdersSummary } from '@/lib/api'

import { createStore } from './createStore'

export type NewOrderBrief = NewOrdersSummary['latest'][number]

const SINCE_KEY = 'nn-admin-orders-since'
const MUTED_KEY = 'nn-admin-sound-muted'

interface State {
  /** New orders not looked at yet, newest first (at most the latest few). */
  unseen: NewOrderBrief[]
  /** How many new orders arrived since the admin last looked (may exceed `unseen`). */
  unseenCount: number
  /** Orders to highlight in the list until they are opened. */
  highlighted: string[]
  muted: boolean
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage disabled: the watcher still works for this tab */
  }
}

const store = createStore<State>({
  unseen: [],
  unseenCount: 0,
  highlighted: [],
  muted: read(MUTED_KEY) === '1',
})

export const newOrders = {
  /** The `since` of the next poll: the server time of the last answer. */
  since: () => read(SINCE_KEY) ?? new Date().toISOString(),
  /** Records a poll answer; returns the orders not reported before. */
  receive(summary: NewOrdersSummary): NewOrderBrief[] {
    write(SINCE_KEY, summary.serverTime)
    if (summary.count === 0) return []
    const known = new Set(store.get().unseen.map((o) => o.id))
    const fresh = summary.latest.filter((o) => !known.has(o.id))
    store.set((s) => ({
      ...s,
      unseen: [...fresh, ...s.unseen].slice(0, 20),
      unseenCount: s.unseenCount + summary.count,
      highlighted: [...new Set([...fresh.map((o) => o.id), ...s.highlighted])],
    }))
    return fresh
  },
  markSeen: () => store.set((s) => ({ ...s, unseen: [], unseenCount: 0 })),
  unhighlight: (id: string) =>
    store.set((s) => ({ ...s, highlighted: s.highlighted.filter((x) => x !== id) })),
  toggleMuted() {
    const muted = !store.get().muted
    write(MUTED_KEY, muted ? '1' : '0')
    store.set((s) => ({ ...s, muted }))
  },
  isMuted: () => store.get().muted,
}

export const useNewOrders = () => store.useStore((s) => s)
