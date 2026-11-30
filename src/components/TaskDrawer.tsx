import { useEffect, useRef, useState } from 'react'
import { CalendarPlus, Moon, Play, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { useStore, type Status } from '../store'
import { go, useUI } from '../lib/nav'
import { useFocus } from '../lib/focus'
import { clockIn, dayKey, fmtMinutes } from '../lib/util'
import { EnergyPicker } from './bits'
import { Checkbox } from './TaskRow'

const ESTIMATES = [5, 15, 30, 60, 120]

/** Starter breakdown prompts — lowers the "where do I even begin" barrier. */
const STARTERS = ['Open the file / app / thing', 'Gather what I need', 'Do the first ugly draft', 'Check it once', 'Send / save / put away']

export function TaskDrawer() {
  const id = useUI((s) => s.openTaskId)
  const close = useUI((s) => s.openTask)
  const task = useStore((s) => s.tasks.find((t) => t.id === id))
  const projects = useStore((s) => s.projects).filter((p) => !p.archived)
  const { updateTask, deleteTask, addStep, toggleStep, removeStep, planForToday, unplan } = useStore()
  const setFocusTask = useFocus((s) => s.setTask)
  const [step, setStep] = useState('')
  const titleRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])

  if (!id || !task) return null
  const isToday = task.plannedFor === dayKey()
  const remaining = task.estimate != null ? Math.max(0, task.estimate - task.spent) : null

  return (
    <div className="drawer-wrap" onClick={() => close(null)}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} aria-label="Task details">
        <header className="drawer-head">
          <Checkbox task={task} big />
          <textarea
            ref={titleRef}
            className="drawer-title"
            value={task.title}
            rows={1}
            onChange={(e) => updateTask(task.id, { title: e.target.value })}
            aria-label="Task title"
          />
          <button className="icon-btn" onClick={() => close(null)} aria-label="Close">
            <X size={20} />
          </button>
        </header>

        <div className="drawer-body">
          <div className="row gap wrap">
            <button
              className="btn btn-primary"
              onClick={() => {
                setFocusTask(task.id)
                close(null)
                go('focus')
              }}
            >
              <Play size={16} /> Focus on this
            </button>
            {isToday ? (
              <button className="btn" onClick={() => unplan(task.id)}>
                <Moon size={16} /> Not today
              </button>
            ) : (
              <button className="btn" onClick={() => planForToday(task.id)}>
                <CalendarPlus size={16} /> Do it today
              </button>
            )}
          </div>

          <section className="field">
            <label>Tiny steps</label>
            <p className="hint">Make the first step so small it feels silly. Starting is the hardest part.</p>
            <ul className="steps">
              {task.steps.map((s) => (
                <li key={s.id} className={s.done ? 'done' : ''}>
                  <label>
                    <input type="checkbox" checked={s.done} onChange={() => toggleStep(task.id, s.id)} />
                    <span>{s.text}</span>
                  </label>
                  <button className="icon-btn subtle" aria-label="Remove step" onClick={() => removeStep(task.id, s.id)}>
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
            <form
              className="inline-add"
              onSubmit={(e) => {
                e.preventDefault()
                if (step.trim()) addStep(task.id, step.trim())
                setStep('')
              }}
            >
              <Plus size={16} />
              <input value={step} onChange={(e) => setStep(e.target.value)} placeholder="Add a step…" />
            </form>
            {task.steps.length === 0 && (
              <div className="starter">
                <Sparkles size={14} /> Stuck? Try a starter:
                {STARTERS.map((s) => (
                  <button key={s} className="pill" onClick={() => addStep(task.id, s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="field">
            <label>Energy it needs</label>
            <EnergyPicker value={task.energy} onChange={(e) => updateTask(task.id, { energy: e })} allowNone />
          </section>

          <section className="field">
            <label>How long, honestly?</label>
            <div className="row gap wrap">
              {ESTIMATES.map((m) => (
                <button
                  key={m}
                  className={`pill ${task.estimate === m ? 'on' : ''}`}
                  onClick={() => updateTask(task.id, { estimate: task.estimate === m ? null : m })}
                >
                  {fmtMinutes(m)}
                </button>
              ))}
            </div>
            {task.estimate != null && (
              <p className="hint">
                Start now → done around <strong>{clockIn(remaining ?? task.estimate)}</strong>.
                {task.spent > 0 && <> You’ve put in {fmtMinutes(task.spent)} so far.</>}
              </p>
            )}
          </section>

          <div className="grid2">
            <section className="field">
              <label htmlFor="proj">Project</label>
              <select id="proj" value={task.projectId ?? ''} onChange={(e) => updateTask(task.id, { projectId: e.target.value || null })}>
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.emoji} {p.name}
                  </option>
                ))}
              </select>
            </section>
            <section className="field">
              <label htmlFor="status">Where is it?</label>
              <select id="status" value={task.status} onChange={(e) => updateTask(task.id, { status: e.target.value as Status })}>
                <option value="inbox">Brain dump (unsorted)</option>
                <option value="next">Up next</option>
                <option value="doing">Doing</option>
                <option value="someday">Someday / maybe</option>
                <option value="done">Done</option>
              </select>
            </section>
            <section className="field">
              <label htmlFor="due">Real deadline?</label>
              <input id="due" type="date" value={task.due ?? ''} onChange={(e) => updateTask(task.id, { due: e.target.value || null })} />
            </section>
          </div>

          <section className="field">
            <label htmlFor="leftoff">📍 Where I left off</label>
            <input
              id="leftoff"
              value={task.leftOff}
              onChange={(e) => updateTask(task.id, { leftOff: e.target.value })}
              placeholder="e.g. “halfway through section 2, need Sam’s numbers”"
            />
            <p className="hint">A breadcrumb for future-you makes it much easier to pick back up after an interruption.</p>
          </section>

          <section className="field">
            <label htmlFor="notes">Notes</label>
            <textarea id="notes" rows={5} value={task.notes} onChange={(e) => updateTask(task.id, { notes: e.target.value })} placeholder="Links, details, anything…" />
          </section>

          <button
            className="btn btn-danger-ghost"
            onClick={() => {
              if (confirm('Delete this task? (Letting things go is allowed.)')) {
                deleteTask(task.id)
                close(null)
              }
            }}
          >
            <Trash2 size={16} /> Delete task
          </button>
        </div>
      </aside>
    </div>
  )
}
