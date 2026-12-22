import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, GripVertical } from 'lucide-react'
import { useStore, type Task } from '../store'
import { moved, placed } from '../lib/order'

type Drag = { id: string; pointerId: number; startY: number; y: number; active: boolean; before: string | null }

/**
 * A list she can put in her own order. Each row gets a grip:
 * - drag it (mouse, pen or finger) to a new place;
 * - focus it and press ↑ / ↓ (keyboard);
 * - tap it for ↑ / ↓ buttons (touch, or anyone who'd rather not drag).
 * Deciding the order once means not re-deciding it every time the list is opened.
 */
export function ReorderList({ tasks, label, children }: { tasks: Task[]; label: string; children: (t: Task) => React.ReactNode }) {
  const reorder = useStore((s) => s.reorderTasks)
  const ids = tasks.map((t) => t.id)
  const [open, setOpen] = useState<string | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [said, setSaid] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const idsRef = useRef(ids)
  idsRef.current = ids

  const move = (id: string, delta: number) => {
    const next = moved(ids, id, delta)
    if (!next) return
    reorder(next)
    const t = tasks.find((x) => x.id === id)
    setSaid(`${t?.title ?? 'Task'}: ${next.indexOf(id) + 1} of ${next.length}`)
    // Keep focus on the grip that moved, so ↑ ↓ can be pressed again and again.
    requestAnimationFrame(() => (listRef.current?.querySelector(`[data-grip="${id}"]`) as HTMLElement | null)?.focus())
  }

  useEffect(() => {
    const beforeAt = (y: number, id: string): string | null => {
      const rows = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-reorder]') ?? [])].filter((el) => el.dataset.reorder !== id)
      for (const el of rows) {
        const r = el.getBoundingClientRect()
        if (y < r.top + r.height / 2) return el.dataset.reorder!
      }
      return null
    }
    const pmove = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d || e.pointerId !== d.pointerId) return
      const active = d.active || Math.abs(e.clientY - d.startY) > 4
      const next = { ...d, y: e.clientY, active, before: active ? beforeAt(e.clientY, d.id) : d.before }
      dragRef.current = next
      setDrag(next)
    }
    const up = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d || e.pointerId !== d.pointerId) return
      dragRef.current = null
      setDrag(null)
      if (!d.active) {
        setOpen((o) => (o === d.id ? null : d.id))
        return
      }
      const next = placed(idsRef.current, d.id, d.before)
      if (next.join() !== idsRef.current.join()) reorder(next)
    }
    const cancel = (e: PointerEvent) => {
      if (dragRef.current?.pointerId !== e.pointerId) return
      dragRef.current = null
      setDrag(null)
    }
    window.addEventListener('pointermove', pmove)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    return () => {
      window.removeEventListener('pointermove', pmove)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
    }
  }, [reorder])

  const dragging = drag?.active ? drag : null
  return (
    <div className="list reorder-list" ref={listRef} role="group" aria-label={label}>
      {tasks.map((t, i) => (
        <div
          key={t.id}
          data-reorder={t.id}
          className={`reorder-item ${dragging?.id === t.id ? 'dragging' : ''} ${dragging && dragging.before === t.id ? 'drop-before' : ''} ${
            dragging && dragging.before === null && i === tasks.length - 1 && dragging.id !== t.id ? 'drop-after' : ''
          }`}
        >
          {tasks.length > 1 && (
            <div className="reorder-tools">
              <button
                type="button"
                className="grip"
                data-grip={t.id}
                aria-label={`Reorder “${t.title}”. Press up or down arrow to move it.`}
                title="Drag to reorder, or tap for ↑ ↓"
                aria-expanded={open === t.id}
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  // No text selection (or native drag of it) while the row is being dragged.
                  e.preventDefault()
                  e.currentTarget.focus()
                  const d: Drag = { id: t.id, pointerId: e.pointerId, startY: e.clientY, y: e.clientY, active: false, before: null }
                  dragRef.current = d
                  setDrag(d)
                }}
                onClick={(e) => {
                  // Keyboard "click" (Enter/Space) has no pointer: toggle the buttons here instead.
                  if (e.detail === 0) setOpen(open === t.id ? null : t.id)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault()
                    move(t.id, e.key === 'ArrowUp' ? -1 : 1)
                  }
                }}
              >
                <GripVertical size={16} aria-hidden="true" />
              </button>
              {open === t.id && (
                <span className="reorder-arrows">
                  <button type="button" className="icon-btn subtle" aria-label={`Move “${t.title}” up`} disabled={i === 0} onClick={() => move(t.id, -1)}>
                    <ChevronUp size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn subtle"
                    aria-label={`Move “${t.title}” down`}
                    disabled={i === tasks.length - 1}
                    onClick={() => move(t.id, 1)}
                  >
                    <ChevronDown size={16} />
                  </button>
                </span>
              )}
            </div>
          )}
          <div className="reorder-body">{children(t)}</div>
        </div>
      ))}
      <span className="sr-only" role="status" aria-live="polite">
        {said}
      </span>
    </div>
  )
}
