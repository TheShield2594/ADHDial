import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { uid } from './util'

export type Phase = 'idle' | 'focus' | 'break'

/** The parking lot only shows the last few; every thought is already saved in Brain Dump. */
const PARKING_MAX = 5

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
      // A running focus block belongs to the task it started with; switch tasks between blocks.
      setTask: (id) => get().phase !== 'focus' && set({ taskId: id }),
      // A new focus block starts with an empty parking lot: what was parked is already in Brain Dump.
      start: (phase, minutes) => set({ phase, blockId: phase === 'focus' ? uid() : get().blockId, parking: phase === 'focus' ? [] : get().parking, finished: null, total: minutes * 60_000, endsAt: Date.now() + minutes * 60_000, pausedLeft: null, warned: false }),
      pause: () => {
        const { endsAt } = get()
        if (endsAt) set({ pausedLeft: Math.max(0, endsAt - Date.now()), endsAt: null })
      },
      resume: () => {
        const { pausedLeft } = get()
        if (pausedLeft != null) set({ endsAt: Date.now() + pausedLeft, pausedLeft: null })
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
      stop: () => set({ phase: 'idle', endsAt: null, pausedLeft: null, total: 0, warned: false }),
      setWarned: () => set({ warned: true }),
      complete: () => set((s) => ({ finished: s.phase, phase: 'idle', endsAt: null, pausedLeft: null, warned: false })),
      ack: () => set({ finished: null }),
      park: (thought) => set((s) => ({ parking: [...s.parking, thought].slice(-PARKING_MAX) })),
      reset: () => set({ taskId: null, blockId: null, phase: 'idle', endsAt: null, pausedLeft: null, total: 0, warned: false, finished: null, parking: [] }),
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
