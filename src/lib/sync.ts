import { create } from 'zustand'
import type { Data, Op } from '../../shared/model'
import { emptyData, takeBatch } from '../../shared/model'
import { getData, rebase, setInFlight, setOpListener, useStore, type Account } from '../store'
import { useFocus } from './focus'

/**
 * Sync engine.
 *
 * - Server present (normal): you sign in; the server's database is the source of truth.
 *   Local changes apply instantly, are queued, and flushed in small batches. The server answers
 *   with its full state and anything still in flight is re-applied on top. Changes made elsewhere
 *   (another device, Grok via MCP) arrive by polling.
 * - No server (plain static hosting / `vite dev` alone): "local" mode, browser storage only.
 *
 * Every request captures the session `generation`; a response that comes back after a sign-out
 * or account switch is ignored, so it can never resurrect the previous account's data.
 */

export interface ServerInfo {
  ok: boolean
  version: string
  composio: boolean
  needsSetup: boolean
  signupOpen: boolean
}

interface StateResponse {
  version: number
  data: Data
  user: Account
}

let info: ServerInfo | null = null
export const serverInfo = () => info

/**
 * True once changes made now are sure to reach the server (or there's no server at all). Until
 * then the app may show cached data, but anything done automatically (a share, a shortcut) waits.
 */
export const useSyncReady = create(() => ({ ready: false }))
const markReady = () => !useSyncReady.getState().ready && useSyncReady.setState({ ready: true })

export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** Bumped on sign-out / account switch; stale responses compare against it and bail. */
let generation = 0
const current = (g: number) => g === generation

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const g = generation
  const res = await fetch(path, { credentials: 'same-origin', ...init, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } })
  if (res.status === 204) return null as T
  const body: unknown = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/') && current(g)) endSession()
    const msg = body && typeof body === 'object' && 'error' in body && typeof body.error === 'string' ? body.error : `Request failed (${res.status})`
    throw new ApiError(msg, res.status)
  }
  return body as T
}

const setStatus = (syncStatus: ReturnType<typeof useStore.getState>['syncStatus']) => {
  if (useStore.getState().syncStatus !== syncStatus) useStore.setState({ syncStatus })
}

/** Forget everything belonging to the signed-in account on this device. */
function endSession() {
  generation++
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = null
  setInFlight(0)
  batchLimit = MAX_BATCH
  useStore.setState({ ...emptyData(), account: null, pending: [], version: 0, syncStatus: 'signedout' })
  useFocus.getState().reset()
}

let flushTimer: ReturnType<typeof setTimeout> | null = null
let flushDue = 0
let flushing = false
let retryMs = 1000

/** The server takes up to 500 ops and 10 MB per request; stay well inside both. */
const MAX_BATCH = 200
const MAX_BYTES = 2_000_000
/** Shrinks while a rejected batch is being split up to find the op the server won't take. */
let batchLimit = MAX_BATCH
/** Reload the server's copy after a refused change, so what's on screen matches what was saved. */
let pullAfter = false

async function flush() {
  flushTimer = null
  if (flushing) return
  const status = useStore.getState().syncStatus
  const batch = takeBatch(useStore.getState().pending, batchLimit, MAX_BYTES)
  if (!batch.length || status === 'signedout' || status === 'local' || status === 'connecting') return
  const g = generation
  flushing = true
  // Until the server answers, these ops are frozen: later edits queue behind them instead of merging in.
  setInFlight(batch.length)
  setStatus('saving')
  try {
    const r = await api<StateResponse>('/api/ops', { method: 'POST', body: JSON.stringify({ ops: batch }) })
    if (!current(g)) return
    const rest = useStore.getState().pending.slice(batch.length)
    setInFlight(0)
    rebase(r.data, r.version, rest)
    retryMs = 1000
    batchLimit = Math.min(MAX_BATCH, batchLimit * 2)
    setStatus(rest.length ? 'saving' : 'synced')
    if (rest.length) schedule(200)
  } catch (e) {
    if (!current(g)) return
    setInFlight(0)
    const code = (e as ApiError).status
    if (code === 400 || code === 413) {
      if (batch.length > 1) {
        // Something in here was refused (or it was too big). Split it and try the halves, so one
        // bad op costs only itself, never the edits around it.
        batchLimit = Math.ceil(batch.length / 2)
        schedule(50)
      } else {
        // This single op can never be accepted: drop it and carry on with the rest.
        console.warn('ADHDial: the server refused a change and it was dropped', batch[0], e)
        useStore.setState({ pending: useStore.getState().pending.slice(1) })
        batchLimit = MAX_BATCH
        if (useStore.getState().pending.length) schedule(50)
        else pullAfter = true // once `flushing` is released below, or pull() would skip it
      }
    } else if (code !== 401) {
      // Unknown outcome (network): safe to resend, because "add" ops are idempotent on the server.
      setStatus('offline')
      schedule((retryMs = Math.min(retryMs * 2, 30_000)))
    }
  } finally {
    if (current(g)) setInFlight(0)
    flushing = false
    if (pullAfter) {
      pullAfter = false
      if (current(g)) void pull(true)
    }
  }
}

/** Flush within `ms`. An earlier flush that's already planned is kept, so steady typing can't put it off forever. */
function schedule(ms = 600) {
  const due = Date.now() + ms
  if (flushTimer && flushDue <= due) return
  if (flushTimer) clearTimeout(flushTimer)
  flushDue = due
  flushTimer = setTimeout(flush, ms)
}

/** A new local edit: soon when online, at the backoff pace when the server can't be reached. */
const onLocalOp = () => schedule(useStore.getState().syncStatus === 'offline' ? Math.max(600, retryMs) : 600)

async function pull(force = false) {
  const s = useStore.getState()
  if (s.pending.length || flushing || s.syncStatus === 'local' || s.syncStatus === 'signedout' || s.syncStatus === 'connecting') return
  const g = generation
  try {
    const r = await api<StateResponse | null>(`/api/state${force ? '' : `?since=${s.version}`}`)
    if (!current(g)) return
    const now = useStore.getState()
    // Never let an older response overwrite a newer acknowledged version.
    if (r && !now.pending.length && r.version >= now.version) rebase(r.data, r.version, [])
    setStatus('synced')
  } catch (e) {
    if (current(g) && (e as ApiError).status !== 401) setStatus('offline')
  }
}

/** Load the signed-in account's data. Throws ApiError(401) when nobody is signed in. */
async function connect() {
  const g = generation
  const r = await api<StateResponse>('/api/state')
  if (!current(g)) return
  const s = useStore.getState()
  const sameUser = s.account?.id === r.user.id
  const local = getData()
  if (!sameUser) {
    // A different account (or first sign-in on this device). Data left over from local-only use
    // is offered up once; another account's cached data is never mixed in.
    generation++
    const carry = !s.account && local.onboarded && !r.data.onboarded
    if (s.account) useFocus.getState().reset()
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

/** Keep trying to load data after a network failure (not after "please sign in"). */
async function connectWithRetry(delay = 2000): Promise<void> {
  try {
    await connect()
  } catch (e) {
    if ((e as ApiError).status === 401) return void setStatus('signedout')
    setStatus('offline')
    await new Promise((r) => setTimeout(r, delay))
    return connectWithRetry(Math.min(delay * 2, 30_000))
  }
}

async function discover(): Promise<ServerInfo | null> {
  try {
    const res = await fetch('/api/health')
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return null
    return (await res.json()) as ServerInfo
  } catch {
    return null
  }
}

let started = false
export async function startSync() {
  info = await discover()
  if (!info) {
    if (!useStore.getState().account) {
      setStatus('local') // genuinely server-less
      return markReady()
    }
    // We've used a server before: it's just unreachable. Keep queueing edits and keep looking.
    setOpListener(() => {})
    setStatus('offline')
    markReady()
    while (!info) {
      await new Promise((r) => setTimeout(r, 5000))
      info = await discover()
    }
  }
  setOpListener(onLocalOp)
  markReady()
  if (useStore.getState().syncStatus !== 'offline') setStatus('connecting')
  await connectWithRetry()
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

/** Throws if the server couldn't be reached, leaving you signed in so you can retry. */
export async function signOut() {
  await api('/api/auth/logout', { method: 'POST' })
  // Don't leave someone's tasks (or parked thoughts) cached on a shared device.
  endSession()
  location.hash = '#/today'
}

export type { Op }
