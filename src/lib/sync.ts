import type { Data, Op } from '../../shared/model'
import { emptyData } from '../../shared/model'
import { getData, rebase, setOpListener, useStore, type Account } from '../store'

/**
 * Sync engine.
 *
 * - Server present (normal): you sign in; the server's database is the source of truth.
 *   Local changes apply instantly, are queued, and flushed in small batches. The server answers
 *   with its full state and anything still in flight is re-applied on top. Changes made elsewhere
 *   (another device, Grok via MCP) arrive by polling.
 * - No server (plain static hosting / `vite dev` alone): "local" mode, browser storage only.
 */

export interface ServerInfo {
  ok: boolean
  version: string
  composio: boolean
  needsSetup: boolean
  signupOpen: boolean
}

let info: ServerInfo | null = null
export const serverInfo = () => info

export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { credentials: 'same-origin', ...init, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } })
  if (res.status === 204) return null as T
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/')) setStatus('signedout')
    throw new ApiError(body.error ?? `Request failed (${res.status})`, res.status)
  }
  return body as T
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
  if (!batch.length || useStore.getState().syncStatus === 'signedout') return
  flushing = true
  setStatus('saving')
  try {
    const r = await api<{ version: number; data: Data }>('/api/ops', { method: 'POST', body: JSON.stringify({ ops: batch }) })
    const rest = useStore.getState().pending.slice(batch.length)
    rebase(r.data, r.version, rest)
    retryMs = 1000
    setStatus(rest.length ? 'saving' : 'synced')
    if (rest.length) schedule(200)
  } catch (e) {
    if ((e as ApiError).status === 400) {
      // The server rejected this batch outright — drop it rather than retrying forever.
      useStore.setState({ pending: useStore.getState().pending.slice(batch.length) })
      void pull(true)
    } else if ((e as ApiError).status !== 401) {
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

async function pull(force = false) {
  const s = useStore.getState()
  if (s.pending.length || flushing || s.syncStatus === 'local' || s.syncStatus === 'signedout') return
  try {
    const r = await api<{ version: number; data: Data } | null>(`/api/state${force ? '' : `?since=${s.version}`}`)
    if (r && !useStore.getState().pending.length) rebase(r.data, r.version, [])
    setStatus('synced')
  } catch (e) {
    if ((e as ApiError).status !== 401) setStatus('offline')
  }
}

/** Load the signed-in account's data. Throws ApiError(401) when nobody is signed in. */
async function connect() {
  const r = await api<{ version: number; data: Data; user: Account }>('/api/state')
  const s = useStore.getState()
  const sameUser = s.account?.id === r.user.id
  const local = getData()
  if (!sameUser) {
    // A different account (or first sign-in on this device). Data left over from local-only use
    // is offered up once; another account's cached data is never mixed in.
    const carry = !s.account && local.onboarded && !r.data.onboarded
    useStore.setState({ account: r.user, pending: [] })
    rebase(r.data, r.version, carry ? [{ type: 'importAll', args: { data: local } }] : [])
  } else {
    useStore.setState({ account: r.user })
    rebase(r.data, r.version, s.pending)
  }
  setStatus('synced')
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  if (useStore.getState().settings.timezone !== tz) useStore.getState().updateSettings({ timezone: tz })
  if (useStore.getState().pending.length) schedule(50)
}

let started = false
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
  setStatus('connecting')
  try {
    await connect()
  } catch (e) {
    setStatus((e as ApiError).status === 401 ? 'signedout' : 'offline')
  }
  if (started) return
  started = true
  setInterval(() => void pull(), 10_000)
  window.addEventListener('focus', () => void pull())
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void pull())
  window.addEventListener('online', () => schedule(50))
}

/** After a successful login/setup/register/reset — the session cookie is now set. */
export async function signedIn() {
  info = { ...(info as ServerInfo), needsSetup: false }
  await connect()
}

export async function signOut() {
  try {
    await api('/api/auth/logout', { method: 'POST' })
  } catch {
    /* offline: still clear locally */
  }
  // Don't leave someone's tasks cached on a shared device.
  useStore.setState({ ...emptyData(), account: null, pending: [], version: 0, syncStatus: 'signedout' })
  localStorage.removeItem('adhdial-focus')
  location.hash = '#/today'
}

export type { Op }
