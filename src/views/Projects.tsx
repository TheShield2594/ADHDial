import { useState } from 'react'
import { Archive, ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { projectColor } from '../../shared/model'
import { useStore, type Project, type Status, type Task } from '../store'
import { go } from '../lib/nav'
import { Empty, Ring } from '../components/bits'
import { TaskRow } from '../components/TaskRow'
import { PageHelp } from '../components/Tour'

const EMOJIS = ['✨', '💼', '🏡', '🎨', '📚', '💪', '💰', '🌱', '🧠', '🎯', '✈️', '🐾']

const COLUMNS: { status: Status; label: string; hint: string }[] = [
  { status: 'someday', label: 'Ideas', hint: 'Someday / maybe' },
  { status: 'next', label: 'Up next', hint: 'Ready when you are' },
  { status: 'doing', label: 'Doing', hint: 'Keep this short' },
  { status: 'done', label: 'Done', hint: 'Look at you go' },
]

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
      <div className="emoji-row">
        {EMOJIS.map((e) => (
          <button type="button" key={e} className={emoji === e ? 'on' : ''} onClick={() => setEmoji(e)}>
            {e}
          </button>
        ))}
      </div>
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Project name" />
      <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why does this matter to you? (helps on low-motivation days)" />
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

function Board({ project }: { project: Project }) {
  const allTasks = useStore((s) => s.tasks)
  const settings = useStore((s) => s.settings)
  const { updateTask, addTask, updateProject, deleteProject } = useStore()
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<Status | null>(null)
  const [adding, setAdding] = useState<Status | null>(null)
  const [title, setTitle] = useState('')
  const tasks = allTasks.filter((t) => t.projectId === project.id)

  const col = (s: Status): Task[] => {
    if (s === 'next') return tasks.filter((t) => t.status === 'next' || t.status === 'inbox')
    if (s === 'done') return tasks.filter((t) => t.status === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
    return tasks.filter((t) => t.status === s)
  }
  const done = tasks.filter((t) => t.status === 'done').length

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
              <span className="emoji">{project.emoji}</span>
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
              if (confirm('Delete this project? Its tasks stay, just without a project.')) {
                deleteProject(project.id)
                go('projects')
              }
            }}
          >
            <Trash2 size={18} />
          </button>
        </div>
      </header>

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
              className={`column ${over === c.status ? 'over' : ''} ${overLimit ? 'over-limit' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setOver(c.status)
              }}
              onDragLeave={() => setOver(null)}
              onDrop={() => {
                if (drag) {
                  const was = allTasks.find((t) => t.id === drag)?.status
                  if (c.status === 'done') {
                    if (was !== 'done') useStore.getState().completeTask(drag) // don't re-stamp an already-done task
                  }
                  else updateTask(drag, { status: c.status, doneAt: null })
                }
                setDrag(null)
                setOver(null)
              }}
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
                {items.slice(0, c.status === 'done' ? 12 : undefined).map((t) => (
                  <div key={t.id} draggable onDragStart={() => setDrag(t.id)} onDragEnd={() => setDrag(null)} className={drag === t.id ? 'dragging' : ''}>
                    <TaskRow task={t} showPlan hideProject />
                  </div>
                ))}
              </div>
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
                    <input autoFocus value={title} onBlur={() => !title && setAdding(null)} onChange={(e) => setTitle(e.target.value)} placeholder="New card…" />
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
      <p className="muted small center">Drag cards between columns, or open one to change where it lives.</p>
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
  const loose = tasks.filter((t) => !t.projectId && (t.status === 'next' || t.status === 'doing'))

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
            const next = pt.filter((t) => t.status === 'next' || t.status === 'inbox').length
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
