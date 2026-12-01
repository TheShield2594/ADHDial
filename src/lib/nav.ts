import { useEffect, useState } from 'react'
import { create } from 'zustand'

export type View = 'today' | 'inbox' | 'focus' | 'tasks' | 'projects' | 'notes' | 'wins' | 'winddown' | 'settings'

export interface Route {
  view: View
  id?: string
}

function parse(): Route {
  const [view, id] = location.hash.replace(/^#\/?/, '').split('/')
  const valid: View[] = ['today', 'inbox', 'focus', 'tasks', 'projects', 'notes', 'wins', 'winddown', 'settings']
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

/** UI-only state (not persisted): which task drawer / palette is open. */
interface UI {
  openTaskId: string | null
  paletteOpen: boolean
  openTask: (id: string | null) => void
  setPalette: (open: boolean) => void
}

export const useUI = create<UI>((set) => ({
  openTaskId: null,
  paletteOpen: false,
  openTask: (id) => set({ openTaskId: id }),
  setPalette: (open) => set({ paletteOpen: open }),
}))
