import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { useLang } from '@/hooks/useLang'
import { api } from '@/lib/api'
import { formatPrice } from '@/lib/formatters'
import { newOrders } from '@/store/newOrdersStore'

/** How often the admin asks the API for new orders while its tab is visible. */
export const POLL_MS = 15_000

function useTabVisible() {
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible')
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  return visible
}

/** A short two-note chime, made with Web Audio (no sound file to download). */
function chime() {
  try {
    const ctx = new AudioContext()
    const notes: [number, number][] = [
      [880, 0],
      [1320, 0.16],
    ]
    for (const [freq, at] of notes) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + at)
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.3)
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + at)
      osc.stop(ctx.currentTime + at + 0.32)
    }
    setTimeout(() => void ctx.close(), 800)
  } catch {
    /* no audio (autoplay policy or unsupported): the toast and badge remain */
  }
}

/**
 * Polls `GET /admin/orders/summary` every 15 seconds, only while the tab is
 * visible (and once right away when it becomes visible again). A new order
 * shows a toast, plays a chime unless muted, bumps the bell counter, highlights
 * the row in the orders list and refreshes the admin's order lists.
 * The browser never reads Firestore: everything goes through the API.
 */
export function NewOrderWatcher() {
  const { t } = useTranslation()
  const lang = useLang()
  const qc = useQueryClient()
  const visible = useTabVisible()

  useEffect(() => {
    if (!visible) return
    let stopped = false
    let running = false
    const tick = async () => {
      if (running) return
      running = true
      try {
        const summary = await api.admin.newOrders(newOrders.since())
        if (stopped) return
        const fresh = newOrders.receive(summary)
        if (summary.count === 0) return
        void qc.invalidateQueries({ queryKey: ['admin', 'orders'] })
        void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] })
        if (fresh.length === 0) return
        const first = fresh[0]!
        toast.success(
          summary.count === 1
            ? t('admin.newOrders.one', {
                code: first.publicCode,
                name: first.customerName,
                total: formatPrice(first.total, lang),
              })
            : t('admin.newOrders.many', { count: summary.count }),
          { id: `new-order-${first.id}`, duration: 8000 },
        )
        if (!newOrders.isMuted()) chime()
      } catch {
        // Offline or signed out: try again at the next tick.
      } finally {
        running = false
      }
    }
    void tick()
    const timer = setInterval(() => void tick(), POLL_MS)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [visible, qc, t, lang])

  return null
}
