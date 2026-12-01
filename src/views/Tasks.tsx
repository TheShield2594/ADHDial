import { useMemo, useState } from 'react'
import { CalendarRange, LayoutList, Repeat as RepeatIcon, Search } from 'lucide-react'
import { useStore, type Energy, type Status, type Task } from '../store'
import { isSnoozed, upcoming, type UpcomingItem } from '../../shared/model'
import { useNow } from '../lib/now'
import { useUI } from '../lib/nav'
import { dayKey, prettyDay } from '../lib/util'
import { ENERGY, Empty } from '../components/bits'
import { TaskRow } from '../components/TaskRow'
import { PageHelp } from '../components/Tour'

/** "I have about…" — only tasks whose remaining estimate fits (un-timed ones always fit). */
const TIMES: { label: string; min: number | null }[] = [
  { label: 'Any time', min: null },
  { label: '5 min', min: 5 },
  { label: '15 min', min: 15 },
  { label: '30 min', min: 30 },
  { label: '1 hour', min: 60 },
]

/** `snoozed` isn't a status: it's where snoozed tasks wait, so they're out of the way but never lost. */
type Group = Status | 'snoozed'
const GROUPS: { status: Group; label: string; hint: string; open: boolean }[] = [
  { status: 'doing', label: 'Doing', hint: 'Already started', open: true },
  { status: 'next', label: 'Up next', hint: 'Ready when you are', open: true },
  { status: 'waiting', label: 'Waiting on…', hint: 'Someone else’s move', open: true },
  { status: 'someday', label: 'Someday / maybe', hint: 'Parked, not forgotten', open: true },
  { status: 'inbox', label: 'Brain dump', hint: 'Not sorted yet', open: false },
  { status: 'snoozed', label: 'Snoozed', hint: 'Back on their day', open: false },
  { status: 'done', label: 'Done', hint: 'Newest first', open: false },
]

const DONE_PAGE = 20
const UPCOMING_DAYS = 14

const KIND_LABEL: Record<UpcomingItem['kind'], string> = { due: 'Due', followUp: 'Check back', planned: 'Planned', repeat: 'Repeats' }

/** The next two weeks, day by day: plans, snoozes, deadlines, check-backs and repeats. */
function Upcoming({ tasks, match, today }: { tasks: Task[]; match: (t: Task) => boolean; today: string }) {
  const openTask = useUI((s) => s.openTask)
  const days = useMemo(
    () =>
      upcoming({ tasks }, today, UPCOMING_DAYS)
        .map((d) => ({ ...d, items: d.items.filter((i) => match(i.task)) }))
        .filter((d) => d.items.length),
    [tasks, match, today],
  )
  if (!days.length)
    return (
      <Empty emoji="🌤️" title="Nothing coming up">
        Nothing planned, due or repeating in the next two weeks. Plan something for later from a task’s “Plan for…”.
      </Empty>
    )
  return (
    <div className="upcoming">
      {days.map((d) => (
        <section key={d.day} className="section upcoming-day" aria-labelledby={`day-${d.day}`}>
          <div className="section-head">
            <h2 id={`day-${d.day}`}>{prettyDay(d.day)}</h2>
            <span className="count">{d.items.length}</span>
          </div>
          <div className="list">
            {d.items.map((i) =>
              i.projected ? (
                <button key={`${i.task.id}:${d.day}`} type="button" className="upcoming-ghost" onClick={() => openTask(i.task.id)}>
                  <RepeatIcon size={14} aria-hidden="true" /> {i.task.title}
                  <span className="muted small"> · repeats</span>
                </button>
              ) : (
                <div key={i.task.id} className="upcoming-item">
                  <span className={`upcoming-kind kind-${i.kind}`}>{KIND_LABEL[i.kind]}</span>
                  <TaskRow task={i.task} />
                </div>
              ),
            )}
          </div>
        </section>
      ))}
    </div>
  )
}

/**
 * Every task in one place, so nothing parked in Someday (or without a project) ever vanishes.
 * The filters answer "what can I do right now?" without having to think about the whole list.
 */
export function Tasks() {
  const tasks = useStore((s) => s.tasks)
  const projects = useStore((s) => s.projects)
  const today = dayKey(new Date(useNow()))
  const [q, setQ] = useState('')
  const [energy, setEnergy] = useState<Energy | null>(null)
  const [minutes, setMinutes] = useState<number | null>(null)
  const [project, setProject] = useState<string>('')
  const [doneShown, setDoneShown] = useState(DONE_PAGE)
  const [mode, setMode] = useState<'status' | 'upcoming'>('status')

  const match = useMemo(() => {
    const lq = q.trim().toLowerCase()
    return (t: Task) =>
      (!lq || t.title.toLowerCase().includes(lq) || t.notes.toLowerCase().includes(lq) || t.waitingOn.toLowerCase().includes(lq)) &&
      (!energy || t.energy === energy) &&
      (minutes == null || t.estimate == null || t.estimate - t.spent <= minutes) &&
      (!project || (project === 'none' ? !t.projectId : t.projectId === project))
  }, [q, energy, minutes, project])

  const groups = useMemo(() => {
    // Today first, then the nearest real deadline, then newest.
    const rank = (t: Task) => [t.plannedFor && t.plannedFor <= today ? 0 : 1, t.due ?? '9999-99-99', -t.createdAt] as const
    const order = (a: Task, b: Task) => {
      const [x, y] = [rank(a), rank(b)]
      return x[0] - y[0] || x[1].localeCompare(y[1]) || x[2] - y[2]
    }
    const shown = tasks.filter(match)
    const byDone = (a: Task, b: Task) => (b.doneAt ?? 0) - (a.doneAt ?? 0)
    // Waiting: the soonest check-back first; ones with no date after.
    const byFollowUp = (a: Task, b: Task) => (a.followUp ?? '9999-99-99').localeCompare(b.followUp ?? '9999-99-99') || order(a, b)
    const bySnooze = (a: Task, b: Task) => a.snoozedUntil!.localeCompare(b.snoozedUntil!) || order(a, b)
    return GROUPS.map((g) => ({
      ...g,
      items:
        g.status === 'snoozed'
          ? shown.filter((t) => isSnoozed(t, today)).sort(bySnooze)
          : shown
              .filter((t) => t.status === g.status && !isSnoozed(t, today))
              .sort(g.status === 'done' ? byDone : g.status === 'waiting' ? byFollowUp : order),
    }))
  }, [tasks, match, today])

  const filtering = !!(q.trim() || energy || minutes != null || project)
  const filterKey = filtering ? JSON.stringify([q.trim().toLowerCase(), energy, minutes, project]) : ''
  const count = groups.reduce((a, g) => a + (g.status === 'done' ? 0 : g.items.length), 0)

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Everything in one place</p>
          <div className="title-row">
            <h1>All tasks</h1>
            <PageHelp view="tasks" name="All tasks" />
          </div>
        </div>
      </header>

      <div className="seg" role="radiogroup" aria-label="Show tasks">
        <button role="radio" aria-checked={mode === 'status'} className={`seg-btn ${mode === 'status' ? 'on' : ''}`} onClick={() => setMode('status')}>
          <LayoutList size={16} /> By status
        </button>
        <button role="radio" aria-checked={mode === 'upcoming'} className={`seg-btn ${mode === 'upcoming' ? 'on' : ''}`} onClick={() => setMode('upcoming')}>
          <CalendarRange size={16} /> Upcoming
        </button>
      </div>

      <section className="card task-filters" data-tour="tasks">
        <div className="search">
          <Search size={17} aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a task…" aria-label="Find a task" />
        </div>
        <div className="filter-row" role="group" aria-label="Time I have">
          <span className="muted small">I have</span>
          {TIMES.map((t) => (
            <button key={t.label} className={`pill ${minutes === t.min ? 'on' : ''}`} aria-pressed={minutes === t.min} onClick={() => setMinutes(t.min)}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="filter-row" role="group" aria-label="Energy">
          <span className="muted small">Energy</span>
          <button className={`pill ${!energy ? 'on' : ''}`} aria-pressed={!energy} onClick={() => setEnergy(null)}>
            Any
          </button>
          {(Object.keys(ENERGY) as Energy[]).map((e) => (
            <button key={e} className={`pill ${energy === e ? 'on' : ''}`} aria-pressed={energy === e} onClick={() => setEnergy(energy === e ? null : e)}>
              {ENERGY[e].label}
            </button>
          ))}
          <select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project" className="filter-select">
            <option value="">All projects</option>
            <option value="none">No project</option>
            {projects
              .filter((p) => !p.archived)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.emoji} {p.name}
                </option>
              ))}
          </select>
        </div>
        {filtering && (
          <p className="muted small" role="status">
            {count === 0 ? 'Nothing open matches. ' : `${count} open ${count === 1 ? 'task fits' : 'tasks fit'}. `}
            <button
              className="linklike"
              onClick={() => {
                setQ('')
                setEnergy(null)
                setMinutes(null)
                setProject('')
              }}
            >
              Clear filters
            </button>
          </p>
        )}
      </section>

      {mode === 'upcoming' ? (
        <Upcoming tasks={tasks} match={match} today={today} />
      ) : tasks.length === 0 ? (
        <Empty emoji="🗒️" title="No tasks yet">
          Brain-dump anything with ⌘K and it lands here.
        </Empty>
      ) : (
        groups.map((g) =>
          g.items.length === 0 ? null : (
            // Remount whenever the filters change, so new matches in a folded group are shown.
            <details key={`${g.status}:${filterKey}`} className="task-group" open={g.open || filtering}>
              <summary>
                <h2>{g.label}</h2>
                <span className="count">{g.items.length}</span>
                <span className="muted small">{g.hint}</span>
              </summary>
              <div className="list">
                {g.status === 'snoozed' && (
                  <p className="muted small">Out of your other lists until their day, when they show up on Today.</p>
                )}
                {(g.status === 'done' ? g.items.slice(0, doneShown) : g.items).map((t) => (
                  <TaskRow key={t.id} task={t} showPlan={g.status !== 'done'} compact={g.status === 'done'} />
                ))}
              </div>
              {g.status === 'done' && g.items.length > doneShown && (
                <button className="linklike small" onClick={() => setDoneShown(doneShown + DONE_PAGE)}>
                  Show {Math.min(DONE_PAGE, g.items.length - doneShown)} more
                </button>
              )}
            </details>
          ),
        )
      )}
    </div>
  )
}
