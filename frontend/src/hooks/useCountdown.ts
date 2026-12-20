import { useEffect, useState } from 'react'

/** Time left until the next local midnight, ticking every second. */
export function useMidnightCountdown() {
  const compute = () => {
    const now = new Date()
    const end = new Date(now)
    end.setHours(24, 0, 0, 0)
    const total = Math.max(0, Math.floor((end.getTime() - now.getTime()) / 1000))
    return { h: Math.floor(total / 3600), m: Math.floor((total % 3600) / 60), s: total % 60 }
  }
  const [left, setLeft] = useState(compute)
  useEffect(() => {
    const id = setInterval(() => setLeft(compute()), 1000)
    return () => clearInterval(id)
  }, [])
  return left
}
