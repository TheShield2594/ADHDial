import { create } from 'zustand'

/**
 * One quiet message at a time, with an optional Undo. Replaces "are you sure?" popups:
 * acting is instant, and a mis-tap is one tap to take back.
 */
export interface Toast {
  id: number
  message: string
  undo?: () => void
}

interface ToastState {
  current: Toast | null
  show: (message: string, undo?: () => void) => void
  dismiss: (id?: number) => void
}

let seq = 0
export const useToast = create<ToastState>((set, get) => ({
  current: null,
  show: (message, undo) => set({ current: { id: ++seq, message, undo } }),
  dismiss: (id) => {
    if (id === undefined || get().current?.id === id) set({ current: null })
  },
}))

export const toast = (message: string, undo?: () => void) => useToast.getState().show(message, undo)
