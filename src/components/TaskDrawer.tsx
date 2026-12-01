import { useEffect, useId, useRef, useState } from 'react'
import { AlarmClock, CalendarClock, CalendarDays, CalendarPlus, ChevronDown, ChevronUp, Moon, Play, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { useStore, type Status } from '../store'
import { go, useUI } from '../lib/nav'
import { useFocus } from '../lib/focus'
import { addDays, clockIn, dayKey, fmtMinutes, prettyDay } from '../lib/util'
import { useDialog } from '../lib/dialog'
import { EnergyPicker } from './bits'
import { Checkbox } from './TaskRow'
import { blockTime, calendarReady } from '../lib/calendar'
import { letGoTask, setTaskStatus } from '../lib/undo'
import { repeatLabel, repeatRule, WEEKDAY_SHORT, weekdayOf, type Repeat, type Task } from '../../shared/model'

/** The common rhythms. Anything else is "Custom…". */
const REPEATS: Repeat[] = [
  { every: 1, unit: 'day' },
  { every: 1, unit: 'weekday' },
  { every: 1, unit: 'week' },
  { every: 2, unit: 'week' },
  { every: 1, unit: 'month' },
]
const repeatKey = (r: Repeat | null) => (r ? `${r.unit}:${r.every}` : '')
/** A preset, as long as it has no weekdays (the "after I finish" switch works with any rhythm). */
const isPreset = (r: Repeat | null) => !!r && !r.days?.length && REPEATS.some((p) => repeatKey(p) === repeatKey(r))
/** Monday first, the way a week is read */
const WEEK = [1, 2, 3, 4, 5, 6, 0]

/**
 * Repeats: a few presets, a Custom… rhythm (every N days/weeks/months, or chosen weekdays such as
 * Mon + Thu), and "after I finish" for chores whose next date counts from when they're done.
 */
function RepeatField({ task }: { task: Task }) {
  const updateTask = useStore((s) => s.updateTask)
  const r = task.repeat ? repeatRule(task.repeat) : null
  const [custom, setCustom] = useState(() => !!r && !isPreset(r))
  const set = (next: Repeat | null) => updateTask(task.id, { repeat: next })
  const fromDone = r?.from === 'done'
  return (
    <section className="field repeat-field">
      <label htmlFor="repeat">Repeats</label>
      <select
        id="repeat"
        value={custom ? 'custom' : repeatKey(r)}
        onChange={(e) => {
          const v = e.target.value
          if (v === 'custom') {
            setCustom(true)
            if (!r) set({ every: 1, unit: 'week', days: [weekdayOf(task.plannedFor ?? task.due ?? dayKey())] })
            return
          }
          setCustom(false)
          const [unit, every] = v.split(':')
          set(unit ? { unit: unit as Repeat['unit'], every: Number(every), ...(fromDone ? { from: 'done' as const } : {}) } : null)
        }}
      >
        <option value="">Doesn’t repeat</option>
        {REPEATS.map((p) => (
          <option key={repeatKey(p)} value={repeatKey(p)}>
            {repeatLabel(p)}
          </option>
        ))}
        <option value="custom">Custom…</option>
      </select>
      {custom && r && (
        <div className="repeat-custom">
          <div className="row gap wrap">
            <span className="small">Every</span>
            <input
              type="number"
              min={1}
              max={365}
              value={r.every}
              aria-label="How many"
              className="num-input"
              onChange={(e) => set({ ...r, every: Math.min(365, Math.max(1, Math.round(+e.target.value) || 1)) })}
            />
            <select
              value={r.unit === 'weekday' ? 'day' : r.unit}
              aria-label="Days, weeks or months"
              onChange={(e) => {
                const unit = e.target.value as Repeat['unit']
                const { days: _d, day: _m, ...rest } = r
                void _d
                void _m
                set({ ...rest, unit })
              }}
              style={{ width: 'auto' }}
            >
              <option value="day">{r.every === 1 ? 'day' : 'days'}</option>
              <option value="week">{r.every === 1 ? 'week' : 'weeks'}</option>
              <option value="month">{r.every === 1 ? 'month' : 'months'}</option>
            </select>
          </div>
          {r.unit === 'week' && (
            <div className="row gap wrap" role="group" aria-label="On these days">
              <span className="small">On</span>
              {WEEK.map((d) => {
                const on = !!r.days?.includes(d)
                return (
                  <button
                    key={d}
                    type="button"
                    className={`pill ${on ? 'on' : ''}`}
                    aria-pressed={on}
                    onClick={() => {
                      const days = on ? (r.days ?? []).filter((x) => x !== d) : [...(r.days ?? []), d]
                      set({ ...r, days })
                    }}
                  >
                    {WEEKDAY_SHORT[d]}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
      {r && (
        <label className="toggle small-toggle">
          <input type="checkbox" checked={fromDone} onChange={(e) => set({ ...r, from: e.target.checked ? 'done' : undefined })} />
          <span>
            <b>Count from when I finish it</b>
            <small>For chores like watering plants: the next date counts from the day you tick it off, not from the schedule.</small>
          </span>
        </label>
      )}
    </section>
  )
}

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

/** Quick picks for "Plan for…": tomorrow, the coming weekend, next Monday. */
function laterPicks(today: string): { label: string; day: string }[] {
  const w = weekdayOf(today)
  // Saturday, or Sunday when it's already Saturday; on a Sunday the weekend is next week's.
  const weekend = w === 6 ? addDays(today, 1) : addDays(today, (6 - w + 7) % 7 || 6)
  return [
    { label: 'Tomorrow', day: addDays(today, 1) },
    { label: w === 0 ? 'Next weekend' : 'This weekend', day: weekend },
    { label: 'Next week', day: addDays(today, (8 - w) % 7 || 7) },
  ]
}

/**
 * Plan for any day, with the option to snooze: out of every list until then. Either way it
 * comes back on Today when its day arrives.
 */
function PlanLater({ task, onDone }: { task: Task; onDone: () => void }) {
  const { planFor, snooze } = useStore()
  const today = dayKey()
  const [hide, setHide] = useState(!!task.snoozedUntil)
  const [date, setDate] = useState(task.plannedFor && task.plannedFor > today ? task.plannedFor : '')
  const choose = (day: string) => {
    if (!day) return
    if (hide && day > today) snooze(task.id, day)
    else planFor(task.id, day)
    onDone()
  }
  return (
    <section className="field card plan-later" aria-label="Plan for another day">
      <div className="row gap wrap" role="group" aria-label="When">
        {laterPicks(today).map((p) => (
          <button key={p.label} type="button" className={`pill ${task.plannedFor === p.day ? 'on' : ''}`} aria-pressed={task.plannedFor === p.day} onClick={() => choose(p.day)}>
            {p.label}
            {prettyDay(p.day) !== p.label && <span className="muted"> · {prettyDay(p.day)}</span>}
          </button>
        ))}
      </div>
      <form
        className="row gap wrap"
        onSubmit={(e) => {
          e.preventDefault()
          choose(date)
        }}
      >
        <input type="date" min={addDays(today, 1)} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Pick a date" style={{ width: 'auto' }} />
        <button className="btn btn-sm" type="submit" disabled={!date || date <= today}>
          Plan it
        </button>
      </form>
      <label className="toggle small-toggle">
        <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
        <span>
          <b>Snooze it until then</b>
          <small>Out of your lists until that day, so it stops tugging at you. Then it shows up on Today.</small>
        </span>
      </label>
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
  const { updateTask, addStep, toggleStep, removeStep, editStep, moveStep, planForToday, unplan, unsnooze } = useStore()
  const setFocusTask = useFocus((s) => s.setTask)
  const [step, setStep] = useState('')
  const [blocking, setBlocking] = useState(false)
  const [later, setLater] = useState(false)
  const laterBtn = useRef<HTMLButtonElement>(null)
  // A real modal: focus moves in, Tab stays in, Escape closes, the rest of the app is inert,
  // and focus goes back to the row that opened it.
  const dialogRef = useDialog<HTMLElement>(() => close(null))
  const titleId = useId()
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

  if (!id || !task) return null
  const today = dayKey()
  const isToday = task.plannedFor === today
  const laterDay = task.plannedFor && task.plannedFor > today ? task.plannedFor : null
  const snoozed = !!task.snoozedUntil && task.snoozedUntil > today
  const remaining = task.estimate != null ? Math.max(0, task.estimate - task.spent) : null

  return (
    <div className="drawer-wrap" onClick={() => close(null)}>
      <aside
        ref={dialogRef}
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="drawer-head">
          <Checkbox task={task} big />
          <textarea
            ref={titleRef}
            id={titleId}
            data-autofocus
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
            {task.status !== 'done' && (
              <button ref={laterBtn} className={`btn ${later ? 'btn-on' : ''}`} aria-expanded={later} onClick={() => setLater(!later)}>
                <CalendarDays size={16} /> Plan for…
              </button>
            )}
            {calendarReady() && (
              <button className={`btn ${blocking ? 'btn-on' : ''}`} onClick={() => setBlocking(!blocking)}>
                <CalendarClock size={16} /> Block time
              </button>
            )}
          </div>
          {laterDay && task.status !== 'done' && (
            <p className="hint plan-note">
              {snoozed ? <AlarmClock size={14} aria-hidden="true" /> : <CalendarDays size={14} aria-hidden="true" />}{' '}
              {snoozed ? 'Snoozed until' : 'Planned for'} <b>{prettyDay(laterDay)}</b>.{' '}
              {snoozed ? 'It’s out of your lists until then, and shows up on Today that day.' : 'It shows up on Today that day.'}{' '}
              {snoozed && (
                <button className="linklike" onClick={() => unsnooze(task.id)}>
                  Show it in my lists now
                </button>
              )}
            </p>
          )}
          {later && (
            <PlanLater
              task={task}
              onDone={() => {
                setLater(false)
                // The panel (and the button that had focus) goes away; keep focus in the drawer.
                laterBtn.current?.focus()
              }}
            />
          )}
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
              {task.steps.map((s, i) => (
                <li key={s.id} className={s.done ? 'done' : ''}>
                  <input type="checkbox" checked={s.done} onChange={() => toggleStep(task.id, s.id)} aria-label={`Done: ${s.text}`} />
                  <input
                    className="step-text"
                    value={s.text}
                    aria-label={`Step ${i + 1}`}
                    onChange={(e) => editStep(task.id, s.id, e.target.value)}
                    // An emptied step goes away when you leave it, instead of leaving a blank row.
                    onBlur={(e) => !e.target.value.trim() && removeStep(task.id, s.id)}
                    onKeyDown={(e) => {
                      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                        e.preventDefault()
                        moveStep(task.id, s.id, i + (e.key === 'ArrowUp' ? -1 : 1))
                      }
                    }}
                  />
                  {task.steps.length > 1 && (
                    <span className="step-move">
                      <button className="icon-btn subtle" aria-label={`Move “${s.text}” up`} disabled={i === 0} onClick={() => moveStep(task.id, s.id, i - 1)}>
                        <ChevronUp size={14} />
                      </button>
                      <button
                        className="icon-btn subtle"
                        aria-label={`Move “${s.text}” down`}
                        disabled={i === task.steps.length - 1}
                        onClick={() => moveStep(task.id, s.id, i + 1)}
                      >
                        <ChevronDown size={14} />
                      </button>
                    </span>
                  )}
                  <button className="icon-btn subtle" aria-label={`Remove “${s.text}”`} onClick={() => removeStep(task.id, s.id)}>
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
                <option value="waiting">Waiting on…</option>
                <option value="someday">Someday / maybe</option>
                <option value="done">Done</option>
              </select>
            </section>
            {task.status === 'waiting' && (
              <>
                <section className="field">
                  <label htmlFor="waiting-on">Waiting on…</label>
                  <input id="waiting-on" value={task.waitingOn} onChange={(e) => updateTask(task.id, { waitingOn: e.target.value })} placeholder="e.g. Sam’s numbers" />
                </section>
                <section className="field">
                  <label htmlFor="follow-up">Check back on</label>
                  <input id="follow-up" type="date" value={task.followUp ?? ''} onChange={(e) => updateTask(task.id, { followUp: e.target.value || null })} />
                </section>
              </>
            )}
            <section className="field">
              <label htmlFor="due">Real deadline?</label>
              <input id="due" type="date" value={task.due ?? ''} onChange={(e) => updateTask(task.id, { due: e.target.value || null })} />
            </section>
          </div>
          <RepeatField key={task.id} task={task} />
          {task.status === 'waiting' && (
            <p className="hint">Waiting tasks stay out of Pick for me and your Big 3. On the check-back day they show up on Today.</p>
          )}
          {task.repeat && task.status !== 'done' && (
            <p className="hint">
              {repeatLabel(task.repeat)}. When you tick it off, a fresh copy comes back on its next date. Missed ones are skipped, never piled up.
            </p>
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
