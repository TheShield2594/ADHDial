import { useState } from 'react'
import { createPortal } from 'react-dom'
import { AlarmClock, CalendarDays, CalendarPlus, Check, Hourglass, ListChecks, Moon, Play, Repeat as RepeatIcon, Star, Trash2, Undo2 } from 'lucide-react'
import { CARRY_PROMPT_AT, carryCount, isSnoozed, projectColor, repeatLabel } from '../../shared/model'
import { useStore, type Task } from '../store'
import { useUI, go } from '../lib/nav'
import { useFocus } from '../lib/focus'
import { completeTask, letGoTask, parkSomeday } from '../lib/undo'
import { addDays, dayKey, fmtMinutes, prettyDay } from '../lib/util'
import { EnergyChip, Ring } from './bits'
import { SwapBigDialog } from './BigThree'

export function Checkbox({ task, big }: { task: Task; big?: boolean }) {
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
        else completeTask(task.id, { from: e.currentTarget })
      }}
    >
      <Check size={big ? 18 : 14} strokeWidth={3} />
    </button>
  )
}

/**
 * The Big 3 star for a task planned today. When Big 3 is full it opens the swap list instead of
 * refusing. Shared by list rows and timeline blocks so both behave the same.
 */
export function StarButton({ task }: { task: Task }) {
  const planForToday = useStore((s) => s.planForToday)
  const updateTask = useStore((s) => s.updateTask)
  const today = dayKey()
  const bigFull = useStore((s) => s.tasks.filter((t) => t.plannedFor === today && t.big && t.status !== 'done').length >= s.settings.bigLimit)
  const bigLimit = useStore((s) => s.settings.bigLimit)
  const [swapping, setSwapping] = useState(false)
  return (
    <>
      <button
        type="button"
        className={`icon-btn star ${task.big ? 'starred' : ''}`}
        title={task.big ? `Move out of Big ${bigLimit}` : `Make it one of today’s Big ${bigLimit}`}
        aria-label={`Big ${bigLimit}: “${task.title}”`}
        aria-pressed={task.big}
        onClick={(e) => {
          e.stopPropagation()
          if (task.big) updateTask(task.id, { big: false })
          else if (bigFull) setSwapping(true)
          else planForToday(task.id, true)
        }}
      >
        <Star size={17} />
      </button>
      {/* Portalled: a row can be mid-drag (transformed), which would trap a fixed-position modal.
          React still bubbles portal events through this row, so stop the pointer events here,
          or a press on the dialog could start dragging the board card behind it. */}
      {swapping &&
        createPortal(
          <div onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
            <SwapBigDialog task={task} onClose={() => setSwapping(false)} />
          </div>,
          document.body,
        )}
    </>
  )
}

/**
 * A task that keeps coming along gets a gentle nudge, never a verdict: make it smaller,
 * park it, or let it go. Shown inline (not a tooltip), so it works on touch screens too.
 */
export function CarryPrompt({ task, today }: { task: Task; today: string }) {
  const openTask = useUI((s) => s.openTask)
  const n = carryCount(task, today)
  if (task.status === 'done' || n < CARRY_PROMPT_AT) return null
  return (
    <div className="carry-prompt" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <p>
        🔁 This one has come along {n} times. That usually means it’s too big, or not right for now. Either is fine.
      </p>
      <div className="row gap wrap">
        <button type="button" className="btn btn-sm" onClick={() => openTask(task.id, 'steps')}>
          <ListChecks size={14} /> Break it down
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => parkSomeday(task.id)}>
          <Moon size={14} /> Someday
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => letGoTask(task.id)}>
          <Trash2 size={14} /> Let it go
        </button>
      </div>
    </div>
  )
}

/** "today", "tomorrow", or "on Mon, Dec 7" */
const relDay = (key: string) => {
  const p = prettyDay(key)
  return ['Today', 'Tomorrow', 'Yesterday'].includes(p) ? p.toLowerCase() : `on ${p}`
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
  const openTask = useUI((s) => s.openTask)
  const setFocusTask = useFocus((s) => s.setTask)
  const done = task.status === 'done'
  const stepsDone = task.steps.filter((s) => s.done).length
  const today = dayKey()
  const isToday = task.plannedFor === today

  return (
    // A plain container: the title is the button that opens the task, and its hit area is
    // stretched over the whole row (CSS), so tapping anywhere still opens it without nesting
    // the checkbox and action buttons inside another button.
    <div className={`task-row ${done ? 'is-done' : ''} ${task.big ? 'is-big' : ''} ${compact ? 'compact' : ''}`}>
      <Checkbox task={task} />
      <div className="task-main">
        <button type="button" className="task-title task-open" onClick={() => openTask(task.id)}>
          {task.title}
        </button>
        {!compact && (
          <div className="task-meta">
            {project && !hideProject && (
              <span className="chip" style={{ ['--c' as string]: projectColor(project.color) }}>
                <span className="dot" /> {project.emoji} {project.name}
              </span>
            )}
            {task.due && !done && <DueChip due={task.due} today={today} />}
            {!done && task.plannedFor && task.plannedFor > today && (
              <span className="chip chip-soft">
                {isSnoozed(task, today) ? <AlarmClock size={13} aria-hidden="true" /> : <CalendarDays size={13} aria-hidden="true" />}{' '}
                {isSnoozed(task, today) ? 'Snoozed, back' : 'Planned'} {relDay(task.plannedFor)}
              </span>
            )}
            {task.energy && <EnergyChip energy={task.energy} />}
            {task.estimate != null && <span className="chip">⏱ {fmtMinutes(task.estimate)}</span>}
            {task.repeat && (
              <span className="chip">
                <RepeatIcon size={13} aria-hidden="true" /> {repeatLabel(task.repeat)}
              </span>
            )}
            {task.steps.length > 0 && (
              <span className="chip">
                <Ring value={stepsDone / task.steps.length} size={14} stroke={2.5} /> {stepsDone}/{task.steps.length} steps
              </span>
            )}
            {task.status === 'waiting' && (
              <span className="chip chip-soft">
                <Hourglass size={13} aria-hidden="true" /> Waiting{task.waitingOn ? ` on ${task.waitingOn}` : ''}
                {task.followUp && ` · check back ${relDay(task.followUp)}`}
              </span>
            )}
            {task.leftOff && !done && <span className="chip chip-soft">📍 left off: {task.leftOff}</span>}
          </div>
        )}
        {!compact && <CarryPrompt task={task} today={today} />}
      </div>
      {!done && (
        <div className="task-actions">
          {showPlan && !isToday && (
            <button className="icon-btn" title="Add to today" aria-label="Add to today" onClick={() => planForToday(task.id)}>
              <CalendarPlus size={17} />
            </button>
          )}
          {isToday && <StarButton task={task} />}
          <button
            className="icon-btn play"
            title="Focus on this"
            aria-label={`Focus on “${task.title}”`}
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
