import { CalendarPlus, Check, Play, Star, Undo2 } from 'lucide-react'
import { projectColor, sourceName } from '../../shared/model'
import { useStore, type Task } from '../store'
import { useUI, go } from '../lib/nav'
import { useFocus } from '../lib/focus'
import { celebrate } from '../lib/sound'
import { addDays, dayKey, fmtMinutes, prettyDay } from '../lib/util'
import { EnergyChip, Ring } from './bits'

export function Checkbox({ task, big }: { task: Task; big?: boolean }) {
  const complete = useStore((s) => s.completeTask)
  const reopen = useStore((s) => s.reopenTask)
  const done = task.status === 'done'
  return (
    <button
      type="button"
      className={`check ${done ? 'done' : ''} ${big ? 'check-big' : ''}`}
      aria-label={done ? `Mark “${task.title}” not done` : `Complete “${task.title}”`}
      onClick={(e) => {
        e.stopPropagation()
        if (done) reopen(task.id)
        else {
          complete(task.id)
          celebrate(task.big)
        }
      }}
    >
      <Check size={big ? 18 : 14} strokeWidth={3} />
    </button>
  )
}

/** Colour-coded deadline: clay red = today or past, amber = tomorrow, neutral = later. */
function DueChip({ due, today }: { due: string; today: string }) {
  if (due < today) return <span className="chip due-urgent">⚑ Was due {prettyDay(due)}</span>
  if (due === today) return <span className="chip due-urgent">⚑ Due today</span>
  if (due === addDays(today, 1)) return <span className="chip due-soon">⚑ Due tomorrow</span>
  return <span className="chip">⚑ Due {prettyDay(due)}</span>
}

export function TaskRow({
  task,
  showPlan = false,
  compact = false,
  hideProject = false,
}: {
  task: Task
  showPlan?: boolean
  compact?: boolean
  hideProject?: boolean
}) {
  const project = useStore((s) => (task.projectId ? s.projects.find((p) => p.id === task.projectId) : undefined))
  const planForToday = useStore((s) => s.planForToday)
  const updateTask = useStore((s) => s.updateTask)
  const openTask = useUI((s) => s.openTask)
  const setFocusTask = useFocus((s) => s.setTask)
  const done = task.status === 'done'
  const stepsDone = task.steps.filter((s) => s.done).length
  const today = dayKey()
  const isToday = task.plannedFor === today

  return (
    <div
      className={`task-row ${done ? 'is-done' : ''} ${task.big ? 'is-big' : ''} ${compact ? 'compact' : ''}`}
      onClick={() => openTask(task.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        // Only the row itself — not keys bubbling up from the checkbox or action buttons.
        if (e.target !== e.currentTarget) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          openTask(task.id)
        }
      }}
    >
      <Checkbox task={task} />
      <div className="task-main">
        <div className="task-title">{task.title}</div>
        {!compact && (
          <div className="task-meta">
            {project && !hideProject && (
              <span className="chip" style={{ ['--c' as string]: projectColor(project.color) }}>
                <span className="dot" /> {project.emoji} {project.name}
              </span>
            )}
            {task.due && !done && <DueChip due={task.due} today={today} />}
            {task.energy && <EnergyChip energy={task.energy} />}
            {task.estimate != null && <span className="chip">⏱ {fmtMinutes(task.estimate)}</span>}
            {task.steps.length > 0 && (
              <span className="chip">
                <Ring value={stepsDone / task.steps.length} size={14} stroke={2.5} /> {stepsDone}/{task.steps.length} steps
              </span>
            )}
            {task.source?.kind === 'task' && (
              <span className="chip chip-soft" title={`Kept in sync with ${sourceName(task.source.app)}`}>
                ⇄ {sourceName(task.source.app)}
              </span>
            )}
            {task.leftOff && !done && <span className="chip chip-soft">📍 left off: {task.leftOff}</span>}
            {task.rolledOver >= 3 && !done && (
              <span className="chip chip-soft" title="This keeps sliding — maybe break it down, delegate, or let it go?">
                🔁 carried {task.rolledOver}×
              </span>
            )}
          </div>
        )}
      </div>
      {!done && (
        <div className="task-actions" onClick={(e) => e.stopPropagation()}>
          {showPlan && !isToday && (
            <button className="icon-btn" title="Add to today" aria-label="Add to today" onClick={() => planForToday(task.id)}>
              <CalendarPlus size={17} />
            </button>
          )}
          {isToday && (
            <button
              className={`icon-btn ${task.big ? 'starred' : ''}`}
              title={task.big ? 'Remove from Big 3' : 'Make it one of today’s Big 3'}
              aria-label="Toggle Big 3"
              onClick={() => (task.big ? updateTask(task.id, { big: false }) : planForToday(task.id, true))}
            >
              <Star size={17} />
            </button>
          )}
          <button
            className="icon-btn play"
            title="Focus on this"
            aria-label="Focus on this"
            onClick={() => {
              setFocusTask(task.id)
              go('focus')
            }}
          >
            <Play size={17} />
          </button>
        </div>
      )}
      {done && (
        <span className="task-actions always">
          <Undo2 size={15} className="muted" aria-hidden="true" />
        </span>
      )}
    </div>
  )
}
