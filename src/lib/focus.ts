import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { idleFocus, type FocusTimer } from '../../shared/model'
import { useStore } from '../store'
import { uid } from './util'

export type Phase = 'idle' | 'focus' | 'break'
export { RUN_GAP_MS } from '../../shared/model'

/** The parking lot only shows the last few; every thought is already saved in Brain Dump. */
const PARKING_MAX = 5

/**
 * The focus timer. What the timer *is* (phase, task, end time, pause) is part of her synced data,
 * so a block started on the laptop shows on the phone, and either can pause, extend or stop it.
 * Every change goes through an op in shared/model.ts. This store mirrors that shared timer and
 * adds what belongs to this device only: the wrap-up warning, the "block done" dialog, the
 * parking lot and the long-focus nudge.
 */
interface FocusState extends FocusTimer {
  warned: boolean
  /** set when a phase runs out, so the UI can offer what's next */
  finished: Phase | null
  parking: string[]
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
  /** Back to a clean, idle state on this device (sign-out, data reset). */
  reset: () => void
}

const act = () => useStore.getState().focusOp
const shared = (): FocusTimer => useStore.getState().focus ?? idleFocus

export const useFocus = create<FocusState>()(
  persist(
    (set, get) => ({
      ...shared(),
      warned: false,
      finished: null,
      parking: [],
      nudged: false,
      setNudged: () => set({ nudged: true }),
      setTask: (id) => act()({ type: 'setFocusTask', args: { taskId: id } }),
      start: (phase, minutes) => {
        // This device started it, so a "done" dialog still showing here is answered.
        set({ finished: null })
        act()({ type: 'startFocus', args: { phase, minutes, now: Date.now(), ...(phase === 'focus' ? { blockId: uid() } : {}) } })
      },
      pause: () => act()({ type: 'pauseFocus', args: { now: Date.now() } }),
      resume: () => act()({ type: 'resumeFocus', args: { now: Date.now() } }),
      extend: (minutes) => act()({ type: 'extendFocus', args: { minutes } }),
      stop: () => act()({ type: 'stopFocus', args: { now: Date.now() } }),
      setWarned: () => set({ warned: true }),
      complete: () => {
        const { phase, endsAt } = get()
        if (phase === 'idle' || endsAt == null) return
        set({ finished: phase })
        act()({ type: 'finishFocus', args: { endsAt, now: Date.now() } })
      },
      ack: () => set({ finished: null }),
      park: (thought) => set((s) => ({ parking: [...s.parking, thought].slice(-PARKING_MAX) })),
      reset: () => set({ ...shared(), warned: false, finished: null, parking: [], nudged: false }),
    }),
    {
      name: 'adhdial-focus',
      // Only this device's part is kept here; the timer itself is saved with the rest of her data.
      partialize: (s) => ({ warned: s.warned, finished: s.finished, parking: s.parking, nudged: s.nudged, blockId: s.blockId, runStart: s.runStart }),
      // Lists saved before the cap existed are trimmed when they load; the timer always comes from the shared data.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<FocusState>
        const timer = shared()
        return {
          ...current,
          warned: p.blockId === timer.blockId && !!p.warned,
          finished: p.finished === 'focus' || p.finished === 'break' ? p.finished : null,
          parking: p.blockId === timer.blockId && Array.isArray(p.parking) ? p.parking.slice(-PARKING_MAX) : [],
          nudged: p.runStart === timer.runStart && !!p.nudged,
          ...timer,
        }
      },
    },
  ),
)

/**
 * Keep the mirror in step with the shared timer, wherever the change came from (this device,
 * another one, an undo). The device-only parts reset when the timer they belong to changes.
 */
useStore.subscribe((s, prev) => {
  const next = s.focus ?? idleFocus
  if (next === (prev.focus ?? idleFocus)) return
  const before = useFocus.getState()
  const local: Partial<FocusState> = {}
  // A new block, a new phase or more time: the wrap-up warning can come again.
  if (next.blockId !== before.blockId || next.phase !== before.phase || next.total !== before.total) local.warned = false
  // A new focus block starts with an empty parking lot: what was parked is already in Brain Dump.
  if (next.phase === 'focus' && next.blockId !== before.blockId) local.parking = []
  if (next.runStart !== before.runStart) local.nudged = false
  // Something is running again (maybe started on another device): the "done" dialog has been answered.
  if (next.phase !== 'idle') local.finished = null
  useFocus.setState({ ...next, ...local })
})

export function remainingMs(s: Pick<FocusTimer, 'endsAt' | 'pausedLeft'>, now = Date.now()) {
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
