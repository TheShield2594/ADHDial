import { useEffect, useState } from 'react'
import { create } from 'zustand'

export type View = 'today' | 'inbox' | 'focus' | 'tasks' | 'projects' | 'notes' | 'wins' | 'winddown' | 'review' | 'settings'

export interface Route {
  view: View
  id?: string
}

function parse(): Route {
  const [view, id] = location.hash.replace(/^#\/?/, '').split('/')
  const valid: View[] = ['today', 'inbox', 'focus', 'tasks', 'projects', 'notes', 'wins', 'winddown', 'review', 'settings']
  return { view: (valid.includes(view as View) ? view : 'today') as View, id: id || undefined }
}

export function go(view: View, id?: string) {
  location.hash = `/${view}${id ? `/${id}` : ''}`
}

export function useRoute(): Route {
  const [r, setR] = useState(parse)
  useEffect(() => {
    const on = () => setR(parse())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return r
}

/** Remembered once Pick for me has been used, so the "Feeling stuck?" tips can step back. */
export const PICK_USED = 'adhdial-pick-used'

/** UI-only state (not persisted): which task drawer / palette is open. */
interface UI {
  openTaskId: string | null
  /** Where in the drawer to start: 'steps' jumps straight to adding a tiny step */
  openAt: 'steps' | null
  paletteOpen: boolean
  /** "Pick for me" is open: reachable from Today, the palette, and a long-press on capture. */
  picking: boolean
  openTask: (id: string | null, at?: 'steps') => void
  setPalette: (open: boolean) => void
  setPicking: (open: boolean) => void
}

export const useUI = create<UI>((set) => ({
  openTaskId: null,
  openAt: null,
  paletteOpen: false,
  picking: false,
  openTask: (id, at) => set({ openTaskId: id, openAt: at ?? null }),
  setPalette: (open) => set({ paletteOpen: open }),
  setPicking: (open) => {
    if (open) {
      try {
        localStorage.setItem(PICK_USED, '1')
      } catch {
        /* storage blocked: the tips card just keeps showing */
      }
    }
    set({ picking: open })
  },
}))
