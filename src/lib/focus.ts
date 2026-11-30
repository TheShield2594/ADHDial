import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Phase = 'idle' | 'focus' | 'break'

interface FocusState {
  taskId: string | null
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
  clearParking: () => void
}

export const useFocus = create<FocusState>()(
  persist(
    (set, get) => ({
      taskId: null,
      phase: 'idle',
      endsAt: null,
      pausedLeft: null,
      total: 0,
      warned: false,
      finished: null,
      parking: [],
      setTask: (id) => set({ taskId: id }),
      start: (phase, minutes) => set({ phase, finished: null, total: minutes * 60_000, endsAt: Date.now() + minutes * 60_000, pausedLeft: null, warned: false }),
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
      park: (thought) => set((s) => ({ parking: [...s.parking, thought] })),
      clearParking: () => set({ parking: [] }),
    }),
    { name: 'adhdial-focus' },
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
