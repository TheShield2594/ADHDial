import { useEffect, useState } from 'react'
import { FileText, ListTodo, RotateCcw, Trash2 } from 'lucide-react'
import { TRASH_DAYS, TRASH_MS } from '../../shared/model'
import { useStore } from '../store'
import { toast } from '../lib/toast'

const DAY = 86_400_000
/** Show a handful; the rest are one tap away, so the list never becomes a wall. */
const SHOWN = 8

const ago = (at: number, now: number) => {
  const days = Math.floor((now - at) / DAY)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}

/**
 * Recently let go: tasks and notes from the last 30 days can come back with one tap. Changing
 * your mind the next day is normal, so nothing here asks why or counts anything.
 */
export function RecentlyLetGo() {
  const trash = useStore((s) => s.trash)
  const undeleteTask = useStore((s) => s.undeleteTask)
  const undeleteNote = useStore((s) => s.undeleteNote)
  const purge = useStore((s) => s.purgeTrash)
  const [all, setAll] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  // Anything past 30 days goes, here too, so a device without a server tidies up the same way.
  useEffect(() => {
    purge()
    const t = setInterval(() => {
      setNow(Date.now())
      purge()
    }, 60 * 60_000)
    return () => clearInterval(t)
  }, [purge])

  const items = [
    ...trash.tasks.map((t) => ({ kind: 'task' as const, id: t.id, title: t.title || 'Untitled task', at: t.deletedAt })),
    ...trash.notes.map((n) => ({ kind: 'note' as const, id: n.id, title: n.title || n.body.split('\n')[0] || 'Untitled note', at: n.deletedAt })),
  ]
    .filter((x) => now - x.at < TRASH_MS)
    .sort((a, b) => b.at - a.at)
  const shown = all ? items : items.slice(0, SHOWN)

  return (
    <section className="card settings" aria-labelledby="let-go-title">
      <h3 id="let-go-title">
        <RotateCcw size={16} /> Recently let go
      </h3>
      <p className="muted small">Tasks and notes you let go of stay here for {TRASH_DAYS} days, in case you need them after all. Then they’re cleared away for good.</p>
      {items.length === 0 ? (
        <p className="muted small">Nothing here right now.</p>
      ) : (
        <>
          <ul className="people">
            {shown.map((x) => {
              // (the server stamps the time, which can be a moment after this page's clock)
              const left = Math.min(TRASH_DAYS, Math.max(1, Math.ceil((x.at + TRASH_MS - now) / DAY)))
              return (
                <li key={`${x.kind}:${x.id}`}>
                  <div className="row gap" style={{ minWidth: 0 }}>
                    <span className="muted" aria-hidden="true">
                      {x.kind === 'task' ? <ListTodo size={16} /> : <FileText size={16} />}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <b className="clip">{x.title}</b>
                      <div className="muted small">
                        {x.kind === 'task' ? 'Task' : 'Note'} · let go {ago(x.at, now)} · kept {left} more day{left === 1 ? '' : 's'}
                      </div>
                    </div>
                  </div>
                  <div className="row gap">
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        if (x.kind === 'task') undeleteTask(x.id)
                        else undeleteNote(x.id)
                        toast(`“${x.title}” is back`)
                      }}
                    >
                      <RotateCcw size={14} /> Restore
                    </button>
                    <button className="btn btn-sm btn-ghost" aria-label={`Clear “${x.title}” away now`} title="Clear away now" onClick={() => purge([x.id])}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
          {items.length > SHOWN && (
            <button className="btn btn-ghost btn-sm" onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : `Show all ${items.length}`}
            </button>
          )}
        </>
      )}
    </section>
  )
}
