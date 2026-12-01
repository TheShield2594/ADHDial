import { useEffect, useRef, useState } from 'react'
import { CalendarClock, CalendarPlus, Moon, Play, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { useStore, type Status } from '../store'
import { go, useUI } from '../lib/nav'
import { useFocus } from '../lib/focus'
import { clockIn, dayKey, fmtMinutes } from '../lib/util'
import { EnergyPicker } from './bits'
import { Checkbox } from './TaskRow'
import { blockTime, calendarReady } from '../lib/calendar'
import { letGoTask, setTaskStatus } from '../lib/undo'
import { repeatLabel, type Repeat } from '../../shared/model'

/** The common rhythms. Anything else (set by an assistant) still shows up as its own option. */
const REPEATS: Repeat[] = [
  { every: 1, unit: 'day' },
  { every: 1, unit: 'weekday' },
  { every: 1, unit: 'week' },
  { every: 2, unit: 'week' },
  { every: 1, unit: 'month' },
]
const repeatKey = (r: Repeat | null) => (r ? `${r.unit}:${r.every}` : '')

const LENGTHS = [15, 25, 30, 45, 60, 90, 120]

/** Timeboxing: put the task on the real calendar so it competes fairly with meetings. */
function BlockTime({ title, minutes, onDone }: { title: string; minutes: number; onDone: () => void }) {
  const next = new Date(Math.ceil(Date.now() / 300_000) * 300_000 + 300_000)
  const [time, setTime] = useState(`${String(next.getHours()).padStart(2, '0')}:${String(next.getMinutes()).padStart(2, '0')}`)
  // Snap to the nearest length the picker actually offers, so what's shown is what gets booked.
  const [mins, setMins] = useState(() => LENGTHS.reduce((a, b) => (Math.abs(b - minutes) < Math.abs(a - minutes) ? b : a)))
  const [state, setState] = useState<'idle' | 'busy' | 'done' | string>('idle')
  return (
    <section className="field card">
      <label>Block time on your calendar</label>
      <div className="row gap wrap">
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} style={{ width: 'auto' }} aria-label="Start time" />
        <select value={mins} onChange={(e) => setMins(+e.target.value)} style={{ width: 'auto' }} aria-label="Length">
          {LENGTHS.map((m) => (
            <option key={m} value={m}>
              {fmtMinutes(m)}
            </option>
          ))}
        </select>
        <button
          className="btn btn-primary"
          disabled={state === 'busy' || state === 'done'}
          onClick={async () => {
            const [h, m] = time.split(':').map(Number)
            const start = new Date()
            start.setHours(h, m, 0, 0)
            setState('busy')
            try {
              await blockTime(title, start, mins)
              setState('done')
              onDone()
            } catch (e) {
              setState((e as Error).message)
            }
          }}
        >
          {state === 'done' ? 'Blocked ✓' : state === 'busy' ? 'Adding…' : 'Add to calendar'}
        </button>
      </div>
      {state !== 'idle' && state !== 'busy' && state !== 'done' && <p className="hint urgent-text">Couldn’t add it: {state}</p>}
    </section>
  )
}

const ESTIMATES = [5, 15, 30, 60, 120]

/** Starter breakdown prompts — lowers the "where do I even begin" barrier. */
const STARTERS = ['Open the file / app / thing', 'Gather what I need', 'Do the first ugly draft', 'Check it once', 'Send / save / put away']

export function TaskDrawer() {
  const id = useUI((s) => s.openTaskId)
  const close = useUI((s) => s.openTask)
  const task = useStore((s) => s.tasks.find((t) => t.id === id))
  const projects = useStore((s) => s.projects).filter((p) => !p.archived)
  const { updateTask, addStep, toggleStep, removeStep, planForToday, unplan } = useStore()
  const setFocusTask = useFocus((s) => s.setTask)
  const [step, setStep] = useState('')
  const [blocking, setBlocking] = useState(false)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const openAt = useUI((s) => s.openAt)
  const calm = useStore((s) => s.settings.calm)
  const stepRef = useRef<HTMLInputElement>(null)

  // Opened to break it down: go straight to the "Add a step" box.
  useEffect(() => {
    if (!id || openAt !== 'steps' || !stepRef.current) return
    const still = calm || matchMedia('(prefers-reduced-motion: reduce)').matches
    stepRef.current.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
    stepRef.current.focus({ preventScroll: true })
  }, [id, openAt, calm])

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
            {calendarReady() && (
              <button className={`btn ${blocking ? 'btn-on' : ''}`} onClick={() => setBlocking(!blocking)}>
                <CalendarClock size={16} /> Block time
              </button>
            )}
          </div>
          {blocking && (
            <BlockTime
              key={task.id}
              title={task.title}
              minutes={Math.max(15, (task.estimate ?? 30) - task.spent)}
              onDone={() => !isToday && planForToday(task.id)}
            />
          )}

          <section className="field">
            <h3 className="field-title" id="steps-title">Tiny steps</h3>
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
              <input ref={stepRef} value={step} onChange={(e) => setStep(e.target.value)} placeholder="Add a step…" aria-label="Add a step" />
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
            <h3 className="field-title">Energy it needs</h3>
            <EnergyPicker value={task.energy} onChange={(e) => updateTask(task.id, { energy: e })} allowNone />
          </section>

          <section className="field">
            <h3 className="field-title" id="estimate-title">How long, honestly?</h3>
            <div className="row gap wrap">
              {ESTIMATES.map((m) => (
                <button
                  key={m}
                  className={`pill ${task.estimate === m ? 'on' : ''}`}
                  aria-pressed={task.estimate === m}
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
              <select id="status" value={task.status} onChange={(e) => {
                  const status = e.target.value as Status
                  // Done → completion with Undo; out of Done → reopening (takes a repeat copy back).
                  setTaskStatus(task.id, status)
                }}>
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
            <section className="field">
              <label htmlFor="repeat">Repeats</label>
              <select
                id="repeat"
                value={repeatKey(task.repeat)}
                onChange={(e) => {
                  const [unit, every] = e.target.value.split(':')
                  updateTask(task.id, { repeat: unit ? { unit: unit as Repeat['unit'], every: Number(every) } : null })
                }}
              >
                <option value="">Doesn’t repeat</option>
                {[...REPEATS, ...(task.repeat && !REPEATS.some((r) => repeatKey(r) === repeatKey(task.repeat)) ? [task.repeat] : [])].map((r) => (
                  <option key={repeatKey(r)} value={repeatKey(r)}>
                    {repeatLabel(r)}
                  </option>
                ))}
              </select>
            </section>
          </div>
          {task.repeat && task.status !== 'done' && (
            <p className="hint">When you tick it off, a fresh copy comes back on its next date. Missed ones are skipped, never piled up.</p>
          )}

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
            {task.source?.link && /^https:\/\//.test(task.source.link) && (
              <p className="hint">
                <a href={task.source.link} target="_blank" rel="noopener noreferrer">
                  Open where this came from →
                </a>
              </p>
            )}
          </section>

          <button
            className="btn btn-danger-ghost"
            onClick={() => {
              close(null)
              letGoTask(task.id)
            }}
          >
            <Trash2 size={16} /> Let it go
          </button>
        </div>
      </aside>
    </div>
  )
}
