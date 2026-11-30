import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, CornerDownLeft, FileText, Inbox, ListTodo, Search } from 'lucide-react'
import { useStore } from '../store'
import { go, useUI, type View } from '../lib/nav'

type Item =
  | { kind: 'capture'; label: string }
  | { kind: 'note'; label: string }
  | { kind: 'task'; id: string; label: string; sub: string }
  | { kind: 'open-note'; id: string; label: string }
  | { kind: 'nav'; view: View; label: string }

const NAV: { view: View; label: string }[] = [
  { view: 'today', label: 'Go to Today' },
  { view: 'inbox', label: 'Go to Brain Dump' },
  { view: 'focus', label: 'Go to Focus' },
  { view: 'projects', label: 'Go to Projects' },
  { view: 'notes', label: 'Go to Notes' },
  { view: 'wins', label: 'Go to Wins' },
  { view: 'winddown', label: 'Start Wind Down' },
  { view: 'settings', label: 'Open Settings' },
]

/**
 * ⌘K / Ctrl+K: the "get it out of my head" box.
 * Enter = straight to the brain dump. No decisions required at capture time.
 */
export function CommandPalette() {
  const open = useUI((s) => s.paletteOpen)
  const setOpen = useUI((s) => s.setPalette)
  const openTask = useUI((s) => s.openTask)
  const tasks = useStore((s) => s.tasks)
  const notes = useStore((s) => s.notes)
  const addTask = useStore((s) => s.addTask)
  const addNote = useStore((s) => s.addNote)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [flash, setFlash] = useState('')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(!useUI.getState().paletteOpen)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])

  useEffect(() => {
    if (open) {
      setQ('')
      setSel(0)
    }
  }, [open])

  const items = useMemo<Item[]>(() => {
    const t = q.trim()
    const lq = t.toLowerCase()
    const out: Item[] = []
    if (t) {
      out.push({ kind: 'capture', label: t })
      out.push({ kind: 'note', label: t })
    }
    const taskHits = tasks
      .filter((x) => x.status !== 'done' && (!lq || x.title.toLowerCase().includes(lq)))
      .slice(0, lq ? 6 : 0)
      .map((x) => ({ kind: 'task' as const, id: x.id, label: x.title, sub: x.status }))
    const noteHits = notes
      .filter((n) => lq && (n.title.toLowerCase().includes(lq) || n.body.toLowerCase().includes(lq)))
      .slice(0, 4)
      .map((n) => ({ kind: 'open-note' as const, id: n.id, label: n.title || 'Untitled note' }))
    const navHits = NAV.filter((n) => !lq || n.label.toLowerCase().includes(lq)).map((n) => ({ kind: 'nav' as const, ...n }))
    return [...out, ...taskHits, ...noteHits, ...navHits]
  }, [q, tasks, notes])

  if (!open) return null

  const run = (it: Item | undefined, keepOpen = false) => {
    if (!it) return
    switch (it.kind) {
      case 'capture':
        addTask({ title: it.label, status: 'inbox' })
        setFlash(`Caught it: “${it.label}”`)
        setTimeout(() => setFlash(''), 1600)
        setQ('')
        setSel(0)
        if (!keepOpen) setOpen(false)
        return
      case 'note': {
        const id = addNote({ title: it.label })
        setOpen(false)
        go('notes', id)
        return
      }
      case 'task':
        setOpen(false)
        openTask(it.id)
        return
      case 'open-note':
        setOpen(false)
        go('notes', it.id)
        return
      case 'nav':
        setOpen(false)
        go(it.view)
    }
  }

  return (
    <div className="palette-wrap" onClick={() => setOpen(false)}>
      <div className="palette" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Capture or search">
        <div className="palette-input">
          <Search size={18} />
          <input
            ref={input}
            autoFocus
            value={q}
            placeholder="Dump a thought, or search…"
            onChange={(e) => {
              setQ(e.target.value)
              setSel(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false)
              else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setSel((s) => Math.min(items.length - 1, s + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSel((s) => Math.max(0, s - 1))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                // Shift+Enter = rapid-fire capture: keep the box open for the next thought
                run(items[sel], e.shiftKey)
              }
            }}
          />
          <kbd>esc</kbd>
        </div>
        {flash && <div className="palette-flash">✓ {flash}</div>}
        <ul className="palette-list">
          {items.map((it, i) => (
            <li key={i} className={i === sel ? 'sel' : ''} onMouseEnter={() => setSel(i)} onClick={() => run(it)}>
              {it.kind === 'capture' && (
                <>
                  <Inbox size={16} /> <span>Brain-dump “<b>{it.label}</b>”</span>
                </>
              )}
              {it.kind === 'note' && (
                <>
                  <FileText size={16} /> <span>New note “<b>{it.label}</b>”</span>
                </>
              )}
              {it.kind === 'task' && (
                <>
                  <ListTodo size={16} /> <span>{it.label}</span>
                  <small>{it.sub}</small>
                </>
              )}
              {it.kind === 'open-note' && (
                <>
                  <FileText size={16} /> <span>{it.label}</span>
                  <small>note</small>
                </>
              )}
              {it.kind === 'nav' && (
                <>
                  <ArrowRight size={16} /> <span>{it.label}</span>
                </>
              )}
              {i === sel && <CornerDownLeft size={14} className="enter" />}
            </li>
          ))}
        </ul>
        <footer className="palette-foot">
          <span>
            <kbd>↵</kbd> capture
          </span>
          <span>
            <kbd>⇧↵</kbd> capture & keep going
          </span>
          <span>
            <kbd>↑↓</kbd> move
          </span>
        </footer>
      </div>
    </div>
  )
}
