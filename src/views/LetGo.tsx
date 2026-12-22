import { useEffect, useState } from 'react'
import { FileText, FolderKanban, ListTodo, RotateCcw, Trash2 } from 'lucide-react'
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
 * Recently let go: tasks, notes and projects from the last 30 days can come back with one tap. Changing
 * your mind the next day is normal, so nothing here asks why or counts anything.
 */
export function RecentlyLetGo() {
  const trash = useStore((s) => s.trash)
  const undeleteTask = useStore((s) => s.undeleteTask)
  const undeleteNote = useStore((s) => s.undeleteNote)
  const undeleteProject = useStore((s) => s.undeleteProject)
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
    ...trash.projects.map((p) => ({ kind: 'project' as const, id: p.id, title: p.name || 'Untitled project', at: p.deletedAt })),
  ]
    .filter((x) => now - x.at < TRASH_MS)
    .sort((a, b) => b.at - a.at)
  const shown = all ? items : items.slice(0, SHOWN)

  return (
    <section className="card settings" aria-labelledby="let-go-title">
      <h3 id="let-go-title">
        <RotateCcw size={16} /> Recently let go
      </h3>
      <p className="muted small">Tasks, notes and projects you let go of stay here for {TRASH_DAYS} days, in case you need them after all. Then they’re cleared away for good.</p>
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
                      {x.kind === 'task' ? <ListTodo size={16} /> : x.kind === 'note' ? <FileText size={16} /> : <FolderKanban size={16} />}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <b className="clip">{x.title}</b>
                      <div className="muted small">
                        {{ task: 'Task', note: 'Note', project: 'Project' }[x.kind]} · let go {ago(x.at, now)} · kept {left} more day{left === 1 ? '' : 's'}
                      </div>
                    </div>
                  </div>
                  <div className="row gap">
                    <button
                      className="btn btn-sm"
                      aria-label={`Restore “${x.title}”`}
                      onClick={() => {
                        if (x.kind === 'task') undeleteTask(x.id)
                        else if (x.kind === 'note') undeleteNote(x.id)
                        else undeleteProject(x.id)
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
