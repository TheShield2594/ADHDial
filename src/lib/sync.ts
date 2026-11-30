import type { Data, Op } from '../../shared/model'
import { getData, rebase, setOpListener, useStore } from '../store'

/**
 * Sync engine.
 *
 * - No server (plain static hosting / `vite dev` alone): stays in "local" mode, localStorage only.
 * - Server present: the server is the source of truth. Local ops are applied instantly, queued,
 *   and flushed in small batches. The server answers with its full state, and we re-apply anything
 *   still in flight on top. Changes made elsewhere (e.g. Grok via MCP) arrive by polling.
 */

const TOKEN_KEY = 'adhdial-token'
export const getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}
export const setToken = (t: string) => {
  try {
    localStorage.setItem(TOKEN_KEY, t)
  } catch {
    /* ignore */
  }
}

export interface ServerInfo {
  ok: boolean
  authRequired: boolean
  composio: boolean
  version: string
}

let info: ServerInfo | null = null
export const serverInfo = () => info

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${getToken()}`, ...(init.headers ?? {}) },
  })
  if (res.status === 401) {
    useStore.setState({ syncStatus: 'locked' })
    throw new Error('unauthorized')
  }
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
  return (res.status === 204 ? null : await res.json()) as T
}

const setStatus = (syncStatus: ReturnType<typeof useStore.getState>['syncStatus']) => {
  if (useStore.getState().syncStatus !== syncStatus) useStore.setState({ syncStatus })
}

let flushTimer: ReturnType<typeof setTimeout> | null = null
let flushing = false
let retryMs = 1000

async function flush() {
  flushTimer = null
  if (flushing) return
  const batch = useStore.getState().pending
  if (!batch.length) return
  flushing = true
  setStatus('saving')
  try {
    const r = await api<{ version: number; data: Data }>('/api/ops', { method: 'POST', body: JSON.stringify({ ops: batch }) })
    // anything dispatched while we were waiting is still pending
    const rest = useStore.getState().pending.slice(batch.length)
    rebase(r.data, r.version, rest)
    retryMs = 1000
    setStatus(rest.length ? 'saving' : 'synced')
    if (rest.length) schedule(200)
  } catch (e) {
    if ((e as Error).message !== 'unauthorized') {
      setStatus('offline')
      schedule((retryMs = Math.min(retryMs * 2, 30_000)))
    }
  } finally {
    flushing = false
  }
}

function schedule(ms = 600) {
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = setTimeout(flush, ms)
}

async function pull() {
  const s = useStore.getState()
  if (s.pending.length || flushing || s.syncStatus === 'local' || s.syncStatus === 'locked') return
  try {
    const r = await api<{ version: number; data: Data } | null>(`/api/state?since=${s.version}`)
    if (r && !useStore.getState().pending.length) rebase(r.data, r.version, [])
    setStatus('synced')
  } catch {
    if (useStore.getState().syncStatus !== 'locked') setStatus('offline')
  }
}

async function connect(quiet = false) {
  if (!quiet) setStatus('connecting')
  const r = await api<{ version: number; data: Data }>('/api/state')
  const local = getData()
  const pending = useStore.getState().pending
  if (!r.data.onboarded && local.onboarded) {
    // First connection from a device that already has data: upload it.
    rebase(r.data, r.version, [{ type: 'importAll', args: { data: local } }])
  } else {
    rebase(r.data, r.version, pending)
  }
  setStatus('synced')
  // Let the server know what "today" means for this person.
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  if (useStore.getState().settings.timezone !== tz) useStore.getState().updateSettings({ timezone: tz })
  if (useStore.getState().pending.length) schedule(50)
}

export async function startSync() {
  try {
    const res = await fetch('/api/health')
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) throw new Error('no server')
    info = await res.json()
  } catch {
    setStatus('local')
    return
  }
  setOpListener(() => schedule())
  try {
    await connect()
  } catch (e) {
    if ((e as Error).message !== 'unauthorized') setStatus('offline')
  }
  setInterval(pull, 10_000)
  window.addEventListener('focus', () => void pull())
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void pull())
  window.addEventListener('online', () => schedule(50))
}

/** Called after the user enters a token on the unlock screen. */
export async function unlock(token: string): Promise<boolean> {
  setToken(token)
  try {
    await connect(true)
    return true
  } catch {
    return false
  }
}

export type { Op }
