import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { api, serverInfo } from './sync'

export interface CalEvent {
  id: string
  title: string
  start: string
  end: string
  allDay: boolean
  location?: string
  link?: string
}

/** Today's Google Calendar events (via the server's Composio bridge). Empty when unavailable. */
export function useCalendar(date?: string) {
  const status = useStore((s) => s.syncStatus)
  const [events, setEvents] = useState<CalEvent[]>([])
  const [available, setAvailable] = useState(false)
  /** true when the last refresh failed, so an empty list isn't mistaken for a free day */
  const [stale, setStale] = useState(false)
  useEffect(() => {
    if (!serverInfo()?.composio || status === 'local' || status === 'signedout' || status === 'connecting') return
    let alive = true
    const load = () =>
      api<{ available: boolean; events: CalEvent[] }>(`/api/calendar${date ? `?date=${date}` : ''}`)
        .then((r) => {
          if (!alive) return
          setAvailable(r.available)
          setEvents(r.events ?? [])
          setStale(false)
        })
        .catch(() => alive && setStale(true))
    void load()
    const t = setInterval(load, 5 * 60_000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [date, status])
  return { events, available, stale }
}

export const calendarReady = () => !!serverInfo()?.composio

export function blockTime(title: string, start: Date, minutes: number) {
  return api('/api/calendar/block', { method: 'POST', body: JSON.stringify({ title, start: start.toISOString(), minutes }) })
}
