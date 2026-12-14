import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Compass, CornerDownLeft, Dices, FileText, Inbox, ListTodo, Mic, MicOff, Search, X } from 'lucide-react'
import { useStore } from '../store'
import { go, useUI, type View } from '../lib/nav'
import { startTour } from '../lib/tour'
import { useDictation } from '../lib/voice'

type Item =
  | { kind: 'capture'; key: string; label: string }
  | { kind: 'note'; key: string; label: string }
  | { kind: 'task'; key: string; id: string; label: string; sub: string }
  | { kind: 'open-note'; key: string; id: string; label: string }
  | { kind: 'nav'; key: string; view: View; label: string }
  | { kind: 'tour'; key: string; label: string }
  | { kind: 'pick'; key: string; label: string }

const NAV: { view: View; label: string }[] = [
  { view: 'today', label: 'Go to Today' },
  { view: 'inbox', label: 'Go to Brain Dump' },
  { view: 'focus', label: 'Go to Focus' },
  { view: 'tasks', label: 'Go to All tasks' },
  { view: 'projects', label: 'Go to Projects' },
  { view: 'notes', label: 'Go to Notes' },
  { view: 'wins', label: 'Go to Wins' },
  { view: 'winddown', label: 'Start Wind Down' },
  { view: 'review', label: 'Weekly review' },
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
  const setPicking = useUI((s) => s.setPicking)
  const tasks = useStore((s) => s.tasks)
  const notes = useStore((s) => s.notes)
  const addTask = useStore((s) => s.addTask)
  const addNote = useStore((s) => s.addNote)
  const [q, setQ] = useState('')
  // Selection follows the *item*, not a row number, so it survives results changing underneath.
  const [selKey, setSelKey] = useState<string | null>(null)
  const [flash, setFlash] = useState('')
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const mic = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const opener = useRef<Element | null>(null)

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
      opener.current = document.activeElement
      setQ('')
      setSelKey(null)
    } else if (opener.current instanceof HTMLElement) {
      opener.current.focus() // put focus back where it was
      opener.current = null
    }
  }, [open])

  useEffect(() => () => void (flashTimer.current && clearTimeout(flashTimer.current)), [])

  const caught = (label: string) => {
    setFlash(`Caught it: “${label}”`)
    if (flashTimer.current) clearTimeout(flashTimer.current)
    flashTimer.current = setTimeout(() => setFlash(''), 1600)
  }
  // Voice dump: every pause is captured straight into the brain dump, no Enter needed.
  const voice = useDictation((line) => {
    addTask({ title: line, status: 'inbox' })
    caught(line)
  })
  const stopVoice = voice.stop
  useEffect(() => {
    if (!open) stopVoice()
  }, [open, stopVoice])

  // Make the rest of the page inert while the palette is open.
  useEffect(() => {
    if (!open) return
    const others = [...(document.querySelector('.shell')?.children ?? [])].filter((el) => !el.classList.contains('palette-wrap') && !el.hasAttribute('inert'))
    others.forEach((el) => el.setAttribute('inert', ''))
    return () => others.forEach((el) => el.removeAttribute('inert'))
  }, [open])

  const items = useMemo<Item[]>(() => {
    const t = q.trim()
    const lq = t.toLowerCase()
    const out: Item[] = []
    if (t) {
      out.push({ kind: 'capture', key: 'capture', label: t })
      out.push({ kind: 'note', key: 'note', label: t })
    }
    const taskHits = tasks
      .filter((x) => x.status !== 'done' && (!lq || x.title.toLowerCase().includes(lq)))
      .slice(0, lq ? 6 : 0)
      .map((x) => ({ kind: 'task' as const, key: `t:${x.id}`, id: x.id, label: x.title, sub: x.status }))
    const noteHits = notes
      .filter((n) => lq && (n.title.toLowerCase().includes(lq) || n.body.toLowerCase().includes(lq)))
      .slice(0, 4)
      .map((n) => ({ kind: 'open-note' as const, key: `n:${n.id}`, id: n.id, label: n.title || 'Untitled note' }))
    const navHits = NAV.filter((n) => !lq || n.label.toLowerCase().includes(lq)).map((n) => ({ kind: 'nav' as const, key: `v:${n.view}`, ...n }))
    const pickLabel = 'Pick for me'
    const pickHit = !lq || [pickLabel, 'stuck', 'decide', 'what next', 'random'].some((w) => w.toLowerCase().includes(lq))
    const tourLabel = 'Show me around (guided tour)'
    const tourHit = !lq || [tourLabel, 'help', 'guide', 'how', 'walkthrough'].some((w) => w.toLowerCase().includes(lq))
    return [...out, ...taskHits, ...noteHits, ...(pickHit ? [{ kind: 'pick' as const, key: 'pick', label: pickLabel }] : []), ...navHits, ...(tourHit ? [{ kind: 'tour' as const, key: 'tour', label: tourLabel }] : [])]
  }, [q, tasks, notes])

  const selIndex = Math.max(0, items.findIndex((i) => i.key === selKey))
  const selected = items[selIndex]

  useEffect(() => {
    if (!open) return
    list.current?.querySelector(`[data-key="${CSS.escape(selected?.key ?? '')}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, selected?.key])

  if (!open) return null

  const close = () => setOpen(false)
  const run = (it: Item | undefined, keepOpen = false) => {
    if (!it) return
    switch (it.kind) {
      case 'capture':
        addTask({ title: it.label, status: 'inbox' })
        caught(it.label)
        setQ('')
        setSelKey(null)
        if (!keepOpen) close()
        return
      case 'note': {
        const id = addNote({ title: it.label })
        close()
        go('notes', id)
        return
      }
      case 'task':
        close()
        openTask(it.id)
        return
      case 'open-note':
        close()
        go('notes', it.id)
        return
      case 'nav':
        close()
        go(it.view)
        return
      case 'tour':
        close()
        startTour()
        return
      case 'pick':
        close()
        setPicking(true)
    }
  }

  const optionId = (key: string) => `palette-opt-${key.replace(/[^\w-]/g, '_')}`

  return (
    <div className="palette-wrap" onClick={close}>
      <div className="palette" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Capture or search">
        <div className="palette-input">
          <Search size={18} aria-hidden="true" />
          <input
            ref={input}
            autoFocus
            value={q}
            placeholder={voice.listening ? voice.interim || 'Listening… each pause is one thought' : 'Dump a thought, or search…'}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            aria-activedescendant={selected ? optionId(selected.key) : undefined}
            aria-autocomplete="list"
            onChange={(e) => {
              setQ(e.target.value)
              setSelKey(null)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return // let the IME finish first
              const move = (d: number) => {
                e.preventDefault()
                const next = items[Math.min(items.length - 1, Math.max(0, selIndex + d))]
                if (next) setSelKey(next.key)
              }
              if (e.key === 'Escape') {
                e.stopPropagation() // close the palette only, not the task drawer underneath
                close()
              } else if (e.key === 'ArrowDown') move(1)
              else if (e.key === 'ArrowUp') move(-1)
              else if (e.key === 'Tab') {
                // Focus stays in the palette: Tab moves between the box and the mic.
                e.preventDefault()
                mic.current?.focus()
              }
              else if (e.key === 'Enter') {
                e.preventDefault()
                // Shift+Enter = rapid-fire capture: keep the box open for the next thought
                run(selected, e.shiftKey)
              }
            }}
          />
          {voice.supported && (
            <button
              ref={mic}
              className={`icon-btn subtle mic ${voice.listening ? 'on' : ''}`}
              onClick={() => {
                voice.toggle()
                input.current?.focus()
              }}
              aria-pressed={voice.listening}
              aria-label={voice.listening ? 'Stop voice dump' : 'Voice dump: talk, and each pause is captured'}
              title={voice.listening ? 'Stop listening' : 'Talk it out'}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault()
                  input.current?.focus()
                } else if (e.key === 'Escape') {
                  e.stopPropagation()
                  close()
                }
              }}
            >
              {voice.listening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>
          )}
          <button className="icon-btn subtle" onClick={close} aria-label="Close" tabIndex={-1}>
            <X size={16} />
          </button>
        </div>
        <div role="status" aria-live="polite" className={flash || voice.problem ? 'palette-flash' : 'sr-only'}>
          {flash ? `✓ ${flash}` : voice.problem}
        </div>
        <ul className="palette-list" id="palette-results" role="listbox" aria-label="Results" ref={list}>
          {items.map((it) => {
            const sel = it.key === selected?.key
            return (
              <li
                key={it.key}
                id={optionId(it.key)}
                data-key={it.key}
                role="option"
                aria-selected={sel}
                className={sel ? 'sel' : ''}
                onMouseEnter={() => setSelKey(it.key)}
                onClick={() => run(it)}
              >
                {it.kind === 'capture' && (
                  <>
                    <Inbox size={16} aria-hidden="true" />{' '}
                    <span>
                      Brain-dump “<b>{it.label}</b>”
                    </span>
                  </>
                )}
                {it.kind === 'note' && (
                  <>
                    <FileText size={16} aria-hidden="true" />{' '}
                    <span>
                      New note “<b>{it.label}</b>”
                    </span>
                  </>
                )}
                {it.kind === 'task' && (
                  <>
                    <ListTodo size={16} aria-hidden="true" /> <span>{it.label}</span>
                    <small>{it.sub}</small>
                  </>
                )}
                {it.kind === 'open-note' && (
                  <>
                    <FileText size={16} aria-hidden="true" /> <span>{it.label}</span>
                    <small>note</small>
                  </>
                )}
                {it.kind === 'nav' && (
                  <>
                    <ArrowRight size={16} aria-hidden="true" /> <span>{it.label}</span>
                  </>
                )}
                {it.kind === 'pick' && (
                  <>
                    <Dices size={16} aria-hidden="true" /> <span>{it.label}</span>
                  </>
                )}
                {it.kind === 'tour' && (
                  <>
                    <Compass size={16} aria-hidden="true" /> <span>{it.label}</span>
                  </>
                )}
                {sel && <CornerDownLeft size={14} className="enter" aria-hidden="true" />}
              </li>
            )
          })}
        </ul>
        <footer className="palette-foot" aria-hidden="true">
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
