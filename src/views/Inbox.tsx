import { useRef, useState } from 'react'
import { ArrowRight, CalendarCheck, Cloud, ExternalLink, FileText, ListPlus, Mail, SquareCheck, Trash2, Wand2 } from 'lucide-react'
import { useStore } from '../store'
import { parseLines } from '../lib/util'
import { go } from '../lib/nav'
import { useExternal, type ExternalItem } from '../lib/external'
import { externalDraft } from '../../shared/model'
import { Empty, EnergyPicker } from '../components/bits'
import { TaskRow } from '../components/TaskRow'
import { PageHelp } from '../components/Tour'

const SHOW = 3
/** "2026-12-05" → "Dec 5" (parsed as a plain date, so the day never shifts with the timezone). */
const shortDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

/** A few things waiting in connected apps. Keeping one is a single tap; nothing arrives uninvited. */
function FromApps({ items }: { items: ExternalItem[] }) {
  const { addTask, hideExternal } = useStore()
  const [all, setAll] = useState(false)
  if (!items.length) return null
  const shown = all ? items : items.slice(0, SHOW)
  return (
    <section className="section" aria-label="Waiting in your apps">
      <div className="section-head">
        <h2>Waiting in your apps</h2>
        <span className="muted small">Keep what matters. The rest can stay where it is.</span>
      </div>
      <ul className="from-apps">
        {shown.map((i) => (
          <li key={i.key}>
            <span className="from-apps-icon" aria-hidden="true">
              {i.kind === 'mail' ? <Mail size={16} /> : <SquareCheck size={16} />}
            </span>
            <div className="from-apps-body">
              <b>{i.title}</b>
              <div className="muted small">
                {[i.appName, i.detail, i.due && `due ${shortDay(i.due)}`].filter(Boolean).join(' · ')}
                {i.link && (
                  <>
                    {' · '}
                    <a href={i.link} target="_blank" rel="noopener noreferrer">
                      Open <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </>
                )}
              </div>
            </div>
            <div className="row gap">
              <button className="btn btn-sm btn-primary" onClick={() => addTask(externalDraft(i))}>
                Keep
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => hideExternal(i.key)}>
                Not for me
              </button>
            </div>
          </li>
        ))}
      </ul>
      {items.length > SHOW && (
        <button className="linklike small" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show ${items.length - SHOW} more`}
        </button>
      )}
    </section>
  )
}

export function Inbox() {
  const tasks = useStore((s) => s.tasks)
  const projects = useStore((s) => s.projects)
  const { addTask, updateTask, deleteTask, planForToday, addNote } = useStore()
  const inbox = tasks.filter((t) => t.status === 'inbox')
  const external = useExternal()
  const [text, setText] = useState('')
  const [triage, setTriage] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)

  const dump = () => {
    // One thought per line — paste a whole messy list and it splits itself.
    const lines = parseLines(text)
    lines.reverse().forEach((title) => addTask({ title, status: 'inbox' }))
    setText('')
    ref.current?.focus()
  }

  const current = inbox[0]

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Get it out of your head</p>
          <div className="title-row">
            <h1>Brain Dump</h1>
            <PageHelp view="inbox" name="Brain Dump" />
          </div>
        </div>
      </header>

      <section className="card dump" data-tour="dump">
        <textarea
          ref={ref}
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) dump()
          }}
          placeholder={'Everything buzzing around… one thing per line.\nDon’t organize. Don’t judge. Just dump.'}
        />
        <div className="row between">
          <span className="muted small">Tip: paste a messy list — each line becomes an item. ⌘/Ctrl+Enter to save.</span>
          <button className="btn btn-primary" onClick={dump} disabled={!text.trim()}>
            <ListPlus size={16} /> Dump it
          </button>
        </div>
      </section>

      {inbox.length === 0 ? (
        <Empty emoji="🫧" title="Head’s clear">
          Nothing waiting to be sorted. Capture anything, any time, with ⌘K.
        </Empty>
      ) : triage && current ? (
        <section className="card triage">
          <p className="eyebrow">
            Sorting {inbox.length} left · one at a time
          </p>
          <h2>{current.title}</h2>
          <div className="field">
            <label>Energy it needs (optional)</label>
            <EnergyPicker value={current.energy} onChange={(e) => updateTask(current.id, { energy: e })} allowNone />
          </div>
          <div className="field">
            <label htmlFor="tp">Project (optional)</label>
            <select id="tp" value={current.projectId ?? ''} onChange={(e) => updateTask(current.id, { projectId: e.target.value || null })}>
              <option value="">No project</option>
              {projects
                .filter((p) => !p.archived)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.emoji} {p.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="triage-actions">
            <button className="btn btn-primary" onClick={() => planForToday(current.id)}>
              <CalendarCheck size={16} /> Today
            </button>
            <button className="btn" onClick={() => updateTask(current.id, { status: 'next' })}>
              <ArrowRight size={16} /> Up next
            </button>
            <button className="btn" onClick={() => updateTask(current.id, { status: 'someday' })}>
              <Cloud size={16} /> Someday
            </button>
            <button
              className="btn"
              onClick={() => {
                addNote({ title: current.title, body: current.notes })
                deleteTask(current.id)
              }}
            >
              <FileText size={16} /> It’s a note
            </button>
            <button className="btn btn-danger-ghost" onClick={() => deleteTask(current.id)}>
              <Trash2 size={16} /> Let it go
            </button>
          </div>
          <button className="linklike small" onClick={() => setTriage(false)}>
            Stop sorting — that’s enough for now
          </button>
        </section>
      ) : (
        <section className="section">
          <div className="section-head">
            <h2>{inbox.length} waiting</h2>
            <button className="btn btn-primary btn-sm" onClick={() => setTriage(true)}>
              <Wand2 size={15} /> Sort one at a time
            </button>
          </div>
          <div className="list">
            {inbox.map((t) => (
              <TaskRow key={t.id} task={t} showPlan />
            ))}
          </div>
        </section>
      )}
      {!triage && <FromApps items={external} />}
      {inbox.length > 0 && !triage && (
        <p className="muted small center">
          Not everything needs doing. Some things just needed to leave your head. <button className="linklike" onClick={() => go('notes')}>Notes →</button>
        </p>
      )}
    </div>
  )
}
