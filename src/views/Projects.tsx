import { useEffect, useRef, useState } from 'react'
import { Archive, ArrowLeft, ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react'
import { byOrder, isSnoozed, PALETTE, projectColor } from '../../shared/model'
import { dayKey } from '../lib/util'
import { useStore, type Project, type Status, type Task } from '../store'
import { go } from '../lib/nav'
import { Empty, Ring } from '../components/bits'
import { TaskRow } from '../components/TaskRow'
import { moved, placed } from '../lib/order'
import { PageHelp } from '../components/Tour'
import { deleteProject, setTaskStatus } from '../lib/undo'

const EMOJIS = ['✨', '💼', '🏡', '🎨', '📚', '💪', '💰', '🌱', '🧠', '🎯', '✈️', '🐾']

const COLUMNS: { status: Status; label: string; hint: string }[] = [
  { status: 'someday', label: 'Ideas', hint: 'Someday / maybe' },
  { status: 'next', label: 'Up next', hint: 'Ready when you are' },
  { status: 'doing', label: 'Doing', hint: 'Keep this short' },
  { status: 'done', label: 'Done', hint: 'Look at you go' },
]

/** The column a task shows in (brain-dump and waiting items sit in "Up next"). */
const columnOf = (t: Task): Status => (t.status === 'inbox' || t.status === 'waiting' ? 'next' : t.status)

/** A column's cards: her own order, except Done, which is newest first. Snoozed cards wait in All tasks. */
function cardsIn(tasks: Task[], projectId: string, s: Status): Task[] {
  const today = dayKey()
  const mine = tasks.filter((t) => t.projectId === projectId && columnOf(t) === s && !isSnoozed(t, today))
  return s === 'done' ? mine.sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)) : mine.sort(byOrder)
}

type Drag = { id: string; x: number; y: number }
type Pending = { id: string; pointerId: number; x: number; y: number; touch: boolean; timer?: number; active: boolean }

/**
 * Drag cards with pointer events, so mouse, pen and touch all work. A mouse drag starts after a
 * small move; on touch, press and hold a card for a moment (a quick swipe still scrolls).
 */
function useCardDrag(onDrop: (id: string, to: Status, before: string | null) => void) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const [over, setOver] = useState<Status | null>(null)
  const pending = useRef<Pending | null>(null)
  const activateRef = useRef<(x: number, y: number) => void>(() => {})
  const swallowClick = useRef(false)
  const dropRef = useRef(onDrop)
  dropRef.current = onDrop

  useEffect(() => {
    /** The card the dropped one lands above (null = the end of the column). */
    const cardBefore = (column: Status, y: number, id: string): string | null => {
      const cards = [...document.querySelectorAll<HTMLElement>(`[data-column="${column}"] [data-card]`)].filter((el) => el.dataset.card !== id)
      for (const el of cards) {
        const r = el.getBoundingClientRect()
        if (y < r.top + r.height / 2) return el.dataset.card!
      }
      return null
    }
    const columnAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest('[data-column]') as HTMLElement | null)?.dataset.column as Status | undefined
    const activate = (x: number, y: number) => {
      const p = pending.current
      if (!p) return
      p.active = true
      setDrag({ id: p.id, x, y })
      setOver(columnAt(x, y) ?? null)
    }
    activateRef.current = activate
    const end = () => {
      const p = pending.current
      if (p?.timer) clearTimeout(p.timer)
      pending.current = null
      setDrag(null)
      setOver(null)
    }
    const move = (e: PointerEvent) => {
      const p = pending.current
      if (!p || e.pointerId !== p.pointerId) return
      const far = Math.hypot(e.clientX - p.x, e.clientY - p.y)
      if (!p.active) {
        if (p.touch) {
          if (far > 8) end() // moved before the hold finished: it's a scroll, not a drag
        } else if (far > 5) activate(e.clientX, e.clientY)
        return
      }
      setDrag({ id: p.id, x: e.clientX, y: e.clientY })
      setOver(columnAt(e.clientX, e.clientY) ?? null)
    }
    const up = (e: PointerEvent) => {
      const p = pending.current
      if (!p || e.pointerId !== p.pointerId) return
      if (p.active) {
        // Only the click this release produces must not open the card; it fires before this timeout.
        swallowClick.current = true
        window.setTimeout(() => (swallowClick.current = false), 0)
        const to = columnAt(e.clientX, e.clientY)
        if (to) dropRef.current(p.id, to, cardBefore(to, e.clientY, p.id))
      }
      end()
    }
    const cancel = (e: PointerEvent) => pending.current?.pointerId === e.pointerId && end()
    // While a touch drag is on, the page must not scroll under the finger.
    const touchMove = (e: TouchEvent) => pending.current?.active && e.preventDefault()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && pending.current && end()
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('touchmove', touchMove, { passive: false })
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('touchmove', touchMove)
      window.removeEventListener('keydown', key)
      end()
    }
  }, [])

  const cardProps = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0 || pending.current) return
      // Buttons, checkboxes and the "Move to" menu keep working as themselves.
      // (The card's title button covers the whole card, so a drag can start from it.)
      if ((e.target as HTMLElement).closest('button:not(.task-open), input, select, textarea, a')) return
      const touch = e.pointerType === 'touch'
      const p: Pending = { id, pointerId: e.pointerId, x: e.clientX, y: e.clientY, touch, active: false }
      if (touch) p.timer = window.setTimeout(() => pending.current === p && activateRef.current(p.x, p.y), 350)
      pending.current = p
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!swallowClick.current) return
      swallowClick.current = false
      e.stopPropagation()
      e.preventDefault()
    },
    onContextMenu: (e: React.MouseEvent) => pending.current?.touch && e.preventDefault(),
  })

  return { drag, over, cardProps }
}

function NewProject({ onDone }: { onDone: () => void }) {
  const addProject = useStore((s) => s.addProject)
  const [name, setName] = useState('')
  const [why, setWhy] = useState('')
  const [emoji, setEmoji] = useState('✨')
  return (
    <form
      className="card new-project"
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return
        const id = addProject({ name: name.trim(), why: why.trim(), emoji })
        onDone()
        go('projects', id)
      }}
    >
      <div className="emoji-row" role="group" aria-label="Emoji">
        {EMOJIS.map((e) => (
          <button type="button" key={e} aria-pressed={emoji === e} className={emoji === e ? 'on' : ''} onClick={() => setEmoji(e)}>
            {e}
          </button>
        ))}
      </div>
      <label className="field">
        <span>Project name</span>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>Why does this matter to you? (optional)</span>
        <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Helps on low-motivation days" />
      </label>
      <div className="row gap">
        <button className="btn btn-primary" type="submit">
          Create
        </button>
        <button className="btn btn-ghost" type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  )
}

const COLOR_NAMES = ['Blue', 'Sage', 'Amber', 'Lavender', 'Teal', 'Clay']
/** Done shows this many cards at a time */
const DONE_PAGE = 12

/** Change a project's emoji and colour after it's made. Colours come only from the fixed palette. */
function ProjectLook({ project, onDone }: { project: Project; onDone: () => void }) {
  const updateProject = useStore((s) => s.updateProject)
  const current = projectColor(project.color).toUpperCase()
  return (
    <section className="card project-look" aria-label="Emoji and colour">
      <div className="field">
        <span>Emoji</span>
        <div className="emoji-row" role="radiogroup" aria-label="Emoji">
          {EMOJIS.map((e) => (
            <button key={e} type="button" role="radio" aria-checked={project.emoji === e} className={project.emoji === e ? 'on' : ''} onClick={() => updateProject(project.id, { emoji: e })}>
              {e}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Colour</span>
        <div className="color-row" role="radiogroup" aria-label="Colour">
          {PALETTE.map((c, i) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={current === c.toUpperCase()}
              aria-label={COLOR_NAMES[i]}
              title={COLOR_NAMES[i]}
              className={`color-swatch ${current === c.toUpperCase() ? 'on' : ''}`}
              style={{ ['--c' as string]: c }}
              onClick={() => updateProject(project.id, { color: c })}
            />
          ))}
        </div>
      </div>
      <button type="button" className="btn btn-sm btn-ghost" onClick={onDone}>
        Done
      </button>
    </section>
  )
}

function Board({ project }: { project: Project }) {
  const allTasks = useStore((s) => s.tasks)
  const settings = useStore((s) => s.settings)
  const { addTask, updateProject, reorderTasks } = useStore()
  const { drag, over, cardProps } = useCardDrag((id, to, before) => {
    const t = useStore.getState().tasks.find((x) => x.id === id)
    if (!t) return
    if (columnOf(t) !== to) setTaskStatus(id, to)
    // Where it was dropped within the column is where it stays (Done keeps newest first).
    if (to === 'done') return
    const ids = cardsIn(useStore.getState().tasks, project.id, to).map((x) => x.id)
    const next = placed(ids, id, before)
    if (next.join() !== ids.join()) reorderTasks(next)
  })
  const nudge = (s: Status, id: string, delta: number) => {
    const next = moved(cardsIn(useStore.getState().tasks, project.id, s).map((x) => x.id), id, delta)
    if (next) reorderTasks(next)
  }
  const [adding, setAdding] = useState<Status | null>(null)
  const [title, setTitle] = useState('')
  const [styling, setStyling] = useState(false)
  const [doneShown, setDoneShown] = useState(DONE_PAGE)
  const tasks = allTasks.filter((t) => t.projectId === project.id)

  const col = (s: Status): Task[] => cardsIn(allTasks, project.id, s)
  const done = tasks.filter((t) => t.status === 'done').length
  const snoozed = tasks.filter((t) => isSnoozed(t, dayKey())).length

  return (
    <div className="page board-page">
      <header className="page-head">
        <div className="row gap">
          <button className="icon-btn" onClick={() => go('projects')} aria-label="All projects">
            <ArrowLeft size={20} />
          </button>
          <div>
            <p className="eyebrow">Project</p>
            <h1>
              <button
                type="button"
                className="emoji emoji-btn"
                style={{ ['--c' as string]: projectColor(project.color) }}
                aria-label="Change emoji and colour"
                aria-expanded={styling}
                title="Change emoji and colour"
                onClick={() => setStyling(!styling)}
              >
                {project.emoji}
              </button>
              <input className="h1-input" value={project.name} onChange={(e) => updateProject(project.id, { name: e.target.value })} aria-label="Project name" />
            </h1>
          </div>
        </div>
        <div className="row gap">
          <span className="row gap small muted">
            <Ring value={tasks.length ? done / tasks.length : 0} size={28} stroke={4} /> {done}/{tasks.length}
          </span>
          <button className="icon-btn" title="Archive" aria-label="Archive project" onClick={() => { updateProject(project.id, { archived: !project.archived }); go('projects') }}>
            <Archive size={18} />
          </button>
          <button
            className="icon-btn"
            title="Delete project"
            aria-label="Delete project"
            onClick={() => {
              go('projects')
              deleteProject(project.id)
            }}
          >
            <Trash2 size={18} />
          </button>
        </div>
      </header>

      {styling && <ProjectLook project={project} onDone={() => setStyling(false)} />}

      <label className="why">
        <span>💛 Why this matters</span>
        <input value={project.why} onChange={(e) => updateProject(project.id, { why: e.target.value })} placeholder="Write the reason — future-you on a hard day will read this." />
      </label>

      <div className="board">
        {COLUMNS.map((c) => {
          const items = col(c.status)
          const overLimit = c.status === 'doing' && items.length > settings.wipLimit
          return (
            <section
              key={c.status}
              data-column={c.status}
              aria-label={c.label}
              className={`column ${drag && over === c.status ? 'over' : ''} ${overLimit ? 'over-limit' : ''}`}
            >
              <header>
                <h3>{c.label}</h3>
                <span className="count">
                  {items.length}
                  {c.status === 'doing' && ` / ${settings.wipLimit}`}
                </span>
              </header>
              <p className="muted small">{overLimit ? 'Too many plates spinning — finish or park one?' : c.hint}</p>
              <div className="col-items">
                {items.slice(0, c.status === 'done' ? doneShown : undefined).map((t, i) => (
                  <div key={t.id} data-card={t.id} className={`board-card ${drag?.id === t.id ? 'dragging' : ''}`} {...cardProps(t.id)}>
                    <TaskRow task={t} showPlan hideProject />
                    <div className="card-move">
                      <label>
                        <span>Move to</span>
                        <select value={columnOf(t)} onChange={(e) => setTaskStatus(t.id, e.target.value as Status)} aria-label={`Move “${t.title}” to`}>
                          {COLUMNS.map((o) => (
                            <option key={o.status} value={o.status}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      {c.status !== 'done' && items.length > 1 && (
                        <span className="card-order">
                          <button className="icon-btn subtle" aria-label={`Move “${t.title}” up`} disabled={i === 0} onClick={() => nudge(c.status, t.id, -1)}>
                            <ChevronUp size={15} />
                          </button>
                          <button
                            className="icon-btn subtle"
                            aria-label={`Move “${t.title}” down`}
                            disabled={i === items.length - 1}
                            onClick={() => nudge(c.status, t.id, 1)}
                          >
                            <ChevronDown size={15} />
                          </button>
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {c.status === 'done' && items.length > doneShown && (
                <button className="add-card" onClick={() => setDoneShown(doneShown + DONE_PAGE)}>
                  Show {Math.min(DONE_PAGE, items.length - doneShown)} more
                </button>
              )}
              {c.status !== 'done' &&
                (adding === c.status ? (
                  <form
                    className="inline-add"
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (title.trim()) addTask({ title: title.trim(), status: c.status, projectId: project.id })
                      setTitle('')
                    }}
                  >
                    <Plus size={16} />
                    <input autoFocus value={title} onBlur={() => !title && setAdding(null)} onChange={(e) => setTitle(e.target.value)} placeholder="New card…" aria-label={`New card in ${c.label}`} />
                  </form>
                ) : (
                  <button className="add-card" onClick={() => setAdding(c.status)}>
                    <Plus size={15} /> Add
                  </button>
                ))}
            </section>
          )
        })}
      </div>
      {drag && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          {tasks.find((t) => t.id === drag.id)?.title}
        </div>
      )}
      {snoozed > 0 && (
        <p className="muted small center">
          {snoozed === 1 ? '1 card is' : `${snoozed} cards are`} snoozed until later. They come back on their day, or find them in <a href="#/tasks">All tasks</a>.
        </p>
      )}
      <p className="muted small center">
        Drag a card to another column or up and down within one (on a touch screen, press and hold it first), or use its “Move to” menu and arrows.
      </p>
    </div>
  )
}

export function Projects({ id }: { id?: string }) {
  const projects = useStore((s) => s.projects)
  const tasks = useStore((s) => s.tasks)
  const [creating, setCreating] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const project = id ? projects.find((p) => p.id === id) : undefined
  if (project) return <Board project={project} />

  const visible = projects.filter((p) => p.archived === showArchived)
  const loose = tasks.filter((t) => !t.projectId && (t.status === 'next' || t.status === 'doing') && !isSnoozed(t, dayKey()))

  return (
    <div className="page">
      <header className="page-head" data-tour="projects">
        <div>
          <p className="eyebrow">The bigger picture</p>
          <div className="title-row">
            <h1>Projects</h1>
            <PageHelp view="projects" name="Projects" />
          </div>
        </div>
        <button className="btn btn-primary" onClick={() => setCreating(true)}>
          <Plus size={16} /> New project
        </button>
      </header>
      {creating && <NewProject onDone={() => setCreating(false)} />}
      {visible.length === 0 && !creating ? (
        <Empty emoji="🗂️" title={showArchived ? 'Nothing archived' : 'No projects yet'}>
          Projects group related tasks and remind you why they matter.
        </Empty>
      ) : (
        <div className="project-grid">
          {visible.map((p) => {
            const pt = tasks.filter((t) => t.projectId === p.id)
            const d = pt.filter((t) => t.status === 'done').length
            const doing = pt.filter((t) => t.status === 'doing').length
            const next = pt.filter((t) => t.status === 'next' || t.status === 'inbox' || t.status === 'waiting').length
            return (
              <a key={p.id} href={`#/projects/${p.id}`} className="project-card" style={{ ['--c' as string]: projectColor(p.color) }}>
                <div className="row between">
                  <span className="project-emoji">{p.emoji}</span>
                  <Ring value={pt.length ? d / pt.length : 0} size={36} stroke={4} />
                </div>
                <h3>{p.name}</h3>
                {p.why && <p className="muted small">“{p.why}”</p>}
                <div className="row gap small muted">
                  <span>{next} up next</span>·<span>{doing} doing</span>·<span>{d} done</span>
                </div>
              </a>
            )
          })}
        </div>
      )}
      <button className="linklike small" onClick={() => setShowArchived(!showArchived)}>
        {showArchived ? '← Active projects' : 'Show archived'}
      </button>

      {loose.length > 0 && !showArchived && (
        <section className="section">
          <div className="section-head">
            <h2>Loose tasks</h2>
            <span className="muted small">Not in any project — that’s fine</span>
          </div>
          <div className="list">
            {loose.map((t) => (
              <TaskRow key={t.id} task={t} showPlan />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
