import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { freshExternal, type ExternalItem } from '../../shared/model'
import { api, serverInfo } from './sync'

export type { ExternalItem }

/**
 * Flagged mail and open tasks waiting in connected apps (via the server's Composio bridge).
 * Empty when nothing is connected. Items already kept or dismissed drop out straight away,
 * because the list is filtered against the local store as well as on the server.
 */
export function useExternal() {
  const status = useStore((s) => s.syncStatus)
  const tasks = useStore((s) => s.tasks)
  const hiddenExternal = useStore((s) => s.hiddenExternal)
  const [items, setItems] = useState<ExternalItem[]>([])
  useEffect(() => {
    if (!serverInfo()?.composio || status === 'local' || status === 'signedout' || status === 'connecting') return
    let alive = true
    const load = () =>
      api<{ items: ExternalItem[] }>('/api/external')
        .then((r) => alive && setItems(r.items ?? []))
        .catch(() => {})
    void load()
    const t = setInterval(load, 5 * 60_000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [status])
  return freshExternal({ tasks, hiddenExternal }, items)
}
