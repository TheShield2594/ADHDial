import { useEffect, useState } from 'react'

/** Current time that refreshes every minute and when you come back to the tab, so "today" rolls over at midnight. */
export function useNow(ms = 60_000) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const t = setInterval(tick, ms)
    const vis = () => document.visibilityState === 'visible' && tick()
    document.addEventListener('visibilitychange', vis)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', vis)
    }
  }, [ms])
  return now
}
