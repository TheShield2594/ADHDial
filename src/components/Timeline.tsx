import { useState } from 'react'
import { ArrowRight, CalendarClock } from 'lucide-react'
import { useStore, type Task } from '../store'
import { useUI } from '../lib/nav'
import { blockTime, calendarReady, type CalEvent } from '../lib/calendar'
import { dayEnd, planTimeline } from '../lib/timeline'
import { Checkbox, StarButton } from './TaskRow'
import { ENERGY } from './bits'

const PX_PER_MIN = 1.6
/**
 * How far the now line must be from an hour mark before that hour's label shows too, in rem:
 * the two labels are about 0.75rem type, so this keeps their boxes apart at any text size.
 */
const NOW_CLEARANCE_REM = 1.6
const MIN = 60_000
const hm = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
const hourLabel = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric' })

/** "Block this time": put a slotted task on the real calendar, right where the timeline put it. */
function BlockButton({ task, start, minutes }: { task: Task; start: number; minutes: number }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  return (
    <button
      type="button"
      className="btn btn-sm btn-ghost tl-block-btn"
      disabled={state === 'busy' || state === 'done'}
      title={state === 'error' ? 'Couldn’t add it to your calendar. Try again?' : 'Put this on your calendar'}
      onClick={async (e) => {
        e.stopPropagation()
        setState('busy')
        try {
          await blockTime(task.title, new Date(start), minutes)
          setState('done')
        } catch {
          setState('error')
        }
      }}
    >
      <CalendarClock size={14} />{' '}
      {/* On a phone the idle label is there for screen readers only, so the task title keeps its room. */}
      <span className={state === 'idle' ? 'tl-block-label' : ''}>
        {state === 'done' ? 'Blocked ✓' : state === 'busy' ? 'Adding…' : state === 'error' ? 'Try again' : 'Block it'}
      </span>
    </button>
  )
}

/**
 * Today, drawn: calendar events as fixed blocks, planned tasks slotted into the gaps in her own
 * order, and a "now" line. What won't fit is said gently, with a one-tap way to move it.
 */
export function Timeline({ tasks, events, now }: { tasks: Task[]; events: CalEvent[]; now: number }) {
  const settings = useStore((s) => s.settings)
  const rollOver = useStore((s) => s.rollOver)
  const openTask = useUI((s) => s.openTask)
  const end = dayEnd(now, settings.dayEndsAt, settings.dayStartsAt)
  const { slots, busy, overflow } = planTimeline(tasks, events, now, end)
  const allDay = events.filter((e) => e.allDay)
  const canBlock = calendarReady()

  if (now >= end)
    return (
      <section className="card timeline-card">
        <p className="muted">
          Your planned day ended at {hm(end)}. Anything left can wait for tomorrow. (You can change when your day ends in Settings.)
        </p>
        {overflow.length > 0 && <Overflow tasks={overflow} end={end} onMove={rollOver} />}
      </section>
    )

  const viewStart = Math.floor(now / (60 * MIN)) * 60 * MIN
  const viewEnd = Math.max(end, viewStart + 60 * MIN)
  const y = (ms: number) => ((Math.min(Math.max(ms, viewStart), viewEnd) - viewStart) / MIN) * PX_PER_MIN
  const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const clearance = NOW_CLEARANCE_REM * rootPx
  const hours: number[] = []
  for (let h = viewStart; h <= viewEnd; h += 60 * MIN) hours.push(h)
  // Short things still need room for a readable line, so a block never hides under the next one.
  const box = new Map<string, { top: number; height: number }>()
  let bottom = -Infinity
  // Events are at least 36px, so on a phone the time and title fit on two lines.
  // Task blocks are at least 46px (44px inside their 1px borders), so the checkbox's full tap target fits.
  for (const item of [
    ...busy.map((b) => ({ key: `e:${b.id}`, start: b.start, end: b.end, min: 36 })),
    ...slots.map((s) => ({ key: `t:${s.task.id}`, start: s.start, end: s.end, min: 46 })),
  ].sort((a, b) => a.start - b.start)) {
    const top = Math.max(y(item.start), bottom + 2)
    const height = Math.max(item.min, y(item.end) - y(item.start))
    box.set(item.key, { top, height })
    bottom = top + height
  }

  return (
    <section className="card timeline-card" aria-label="Today as a timeline">
      {allDay.length > 0 && (
        <p className="muted small">
          All day: {allDay.map((e) => e.title).join(' · ')}
        </p>
      )}
      <div className="timeline" style={{ height: Math.max(y(viewEnd), bottom) + 8 }}>
        {hours.map((h) => (
          <div key={h} className="tl-hour" style={{ top: y(h) }}>
            {/* The "Now" label takes this spot when it's close, so the two never overlap. */}
            {Math.abs(y(h) - y(now)) >= clearance && <span>{hourLabel(h)}</span>}
          </div>
        ))}
        {busy.map((b) => (
          <div key={b.id} className="tl-item tl-event" style={box.get(`e:${b.id}`)}>
            <span className="tl-time">
              {hm(b.start)}–{hm(b.end)}
            </span>
            <span className="tl-title">{b.title}</span>
          </div>
        ))}
        {slots.map((s) => {
          const E = s.task.energy ? ENERGY[s.task.energy] : null
          return (
            // Like a list row: the title is the button that opens the task, stretched over the
            // block, and the checkbox, star and Block it sit above it as their own controls.
            <div
              key={s.task.id}
              className={`tl-item tl-task ${s.task.energy ? `energy-${s.task.energy}` : ''} ${s.task.big ? 'is-big' : ''} ${s.blocked ? 'blocked' : ''}`}
              style={box.get(`t:${s.task.id}`)}
            >
              <Checkbox task={s.task} />
              <span className="tl-time">
                {hm(s.start)}–{hm(s.end)}
                {s.guessed && <span title="No estimate yet, so this is a guess"> · about</span>}
                {s.blocked && ' · on your calendar'}
              </span>
              <button type="button" className="tl-title task-open" onClick={() => openTask(s.task.id)}>
                {s.task.title}
              </button>
              {E && (
                <span className="tl-energy" title={`${E.label} energy`}>
                  <E.Icon size={13} aria-hidden="true" />
                  <span className="sr-only">{E.label} energy</span>
                </span>
              )}
              {canBlock && !s.blocked && <BlockButton task={s.task} start={s.start} minutes={Math.round((s.end - s.start) / MIN)} />}
              <StarButton task={s.task} />
            </div>
          )
        })}
        <div className="tl-now" style={{ top: y(now) }} role="img" aria-label={`Now, ${hm(now)}`}>
          <span>Now</span>
        </div>
      </div>
      {tasks.length === 0 && <p className="muted small">Nothing planned yet. The gaps are yours.</p>}
      {overflow.length > 0 && <Overflow tasks={overflow} end={end} onMove={rollOver} />}
      <p className="muted small">Tasks without an estimate get 15 minutes. To change the order, drag them in the list view.</p>
    </section>
  )
}

function Overflow({ tasks, end, onMove }: { tasks: Task[]; end: number; onMove: (id: string) => void }) {
  return (
    <div className="tl-overflow">
      <p>
        {tasks.length === 1 ? 'This one won’t fit' : `These ${tasks.length} won’t fit`} before {hm(end)}. Move one to tomorrow? That’s planning, not failing.
      </p>
      <div className="list">
        {tasks.map((t) => (
          <div key={t.id} className="carry">
            <span>{t.title}</span>
            <button className="btn btn-sm" onClick={() => onMove(t.id)}>
              Tomorrow <ArrowRight size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
