import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { uid } from './util'

export type Phase = 'idle' | 'focus' | 'break'

/** The parking lot only shows the last few; every thought is already saved in Brain Dump. */
const PARKING_MAX = 5
/** Focus blocks with gaps shorter than this between them (a quick break, a pause) count as one run. */
export const RUN_GAP_MS = 10 * 60_000

interface FocusState {
  taskId: string | null
  /** id of the current focus block (stable across tabs and retries) */
  blockId: string | null
  phase: Phase
  /** epoch ms when the current phase ends (while running) */
  endsAt: number | null
  /** ms left when paused */
  pausedLeft: number | null
  total: number // ms in current phase
  warned: boolean
  /** set when a phase runs out, so the UI can offer what's next */
  finished: Phase | null
  parking: string[]
  /** When this unbroken run of focus began (blocks chained with only short gaps) */
  runStart: number | null
  /** The last moment a focus block was running, to tell a short gap from a real break */
  lastFocusAt: number | null
  /** The long-focus nudge was already given for this run */
  nudged: boolean
  setNudged: () => void
  setTask: (id: string | null) => void
  start: (phase: Exclude<Phase, 'idle'>, minutes: number) => void
  pause: () => void
  resume: () => void
  extend: (minutes: number) => void
  stop: () => void
  setWarned: () => void
  complete: () => void
  ack: () => void
  park: (thought: string) => void
  /** Back to a clean, idle state (sign-out, data reset). */
  reset: () => void
}

export const useFocus = create<FocusState>()(
  persist(
    (set, get) => ({
      taskId: null,
      blockId: null,
      phase: 'idle',
      endsAt: null,
      pausedLeft: null,
      total: 0,
      warned: false,
      finished: null,
      parking: [],
      runStart: null,
      lastFocusAt: null,
      nudged: false,
      setNudged: () => set({ nudged: true }),
      // A running focus block belongs to the task it started with; switch tasks between blocks.
      setTask: (id) => get().phase !== 'focus' && set({ taskId: id }),
      // A new focus block starts with an empty parking lot: what was parked is already in Brain Dump.
      start: (phase, minutes) => {
        const now = Date.now()
        // A new run of focus begins unless the last block ended only moments ago.
        const { runStart, lastFocusAt } = get()
        const fresh = !runStart || !lastFocusAt || now - lastFocusAt >= RUN_GAP_MS
        const run = phase === 'focus' ? (fresh ? { runStart: now, nudged: false, lastFocusAt: now } : { lastFocusAt: now }) : {}
        set({ phase, blockId: phase === 'focus' ? uid() : get().blockId, parking: phase === 'focus' ? [] : get().parking, finished: null, total: minutes * 60_000, endsAt: now + minutes * 60_000, pausedLeft: null, warned: false, ...run })
      },
      pause: () => {
        const { endsAt, phase } = get()
        if (endsAt) set({ pausedLeft: Math.max(0, endsAt - Date.now()), endsAt: null, ...(phase === 'focus' ? { lastFocusAt: Date.now() } : {}) })
      },
      resume: () => {
        const { pausedLeft, phase, lastFocusAt } = get()
        const now = Date.now()
        // A long pause was a real break: the run starts again.
        const run = phase === 'focus' && (!lastFocusAt || now - lastFocusAt >= RUN_GAP_MS) ? { runStart: now, nudged: false, lastFocusAt: now } : {}
        if (pausedLeft != null) set({ endsAt: now + pausedLeft, pausedLeft: null, ...run })
      },
      extend: (minutes) => {
        const { endsAt, pausedLeft, total } = get()
        const add = minutes * 60_000
        set({
          total: total + add,
          endsAt: endsAt ? endsAt + add : null,
          pausedLeft: pausedLeft != null ? pausedLeft + add : null,
          warned: false,
        })
      },
      stop: () => set((s) => ({ phase: 'idle', endsAt: null, pausedLeft: null, total: 0, warned: false, ...(s.phase === 'focus' && s.endsAt ? { lastFocusAt: Date.now() } : {}) })),
      setWarned: () => set({ warned: true }),
      complete: () => set((s) => ({ finished: s.phase, phase: 'idle', endsAt: null, pausedLeft: null, warned: false, ...(s.phase === 'focus' ? { lastFocusAt: Date.now() } : {}) })),
      ack: () => set({ finished: null }),
      park: (thought) => set((s) => ({ parking: [...s.parking, thought].slice(-PARKING_MAX) })),
      reset: () => set({ taskId: null, blockId: null, phase: 'idle', endsAt: null, pausedLeft: null, total: 0, warned: false, finished: null, parking: [], runStart: null, lastFocusAt: null, nudged: false }),
    }),
    {
      name: 'adhdial-focus',
      // Lists saved before the cap existed are trimmed when they load.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<FocusState>
        return { ...current, ...p, parking: Array.isArray(p.parking) ? p.parking.slice(-PARKING_MAX) : current.parking }
      },
    },
  ),
)

export function remainingMs(s: Pick<FocusState, 'endsAt' | 'pausedLeft'>, now = Date.now()) {
  if (s.pausedLeft != null) return s.pausedLeft
  if (s.endsAt) return Math.max(0, s.endsAt - now)
  return 0
}

export function fmtClock(ms: number) {
  const total = Math.ceil(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
