import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

/**
 * Guided tour state. UI-only and per-tab: it isn't user data, so it doesn't go through ops
 * or sync. It lives in sessionStorage, so a reload mid-tour picks up where you were.
 */
interface TourState {
  /** Index of the current step, or null when no tour is running. */
  step: number | null
  /** First and last step of a single page's help (the ? button). Null = the full tour. */
  range: [number, number] | null
  start: () => void
  startRange: (from: number, to: number) => void
  goTo: (step: number) => void
  end: () => void
}

export const useTour = create<TourState>()(
  persist(
    (set) => ({
      step: null,
      range: null,
      start: () => set({ step: 0, range: null }),
      startRange: (from, to) => set({ step: from, range: [from, to] }),
      goTo: (step) => set({ step }),
      end: () => set({ step: null, range: null }),
    }),
    { name: 'adhdial-tour', storage: createJSONStorage(() => sessionStorage) },
  ),
)

export const startTour = () => useTour.getState().start()
