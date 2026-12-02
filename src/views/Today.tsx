import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Compass, Dices, Hourglass, List, Play, Plus, Rows3, Sparkles, Star } from 'lucide-react'
import { getData, useStore, type Energy, type Task } from '../store'
import { byOrder, isSnoozed, pickPool, reviewWeek, weekdayOf, weekOf } from '../../shared/model'
import { go, useUI } from '../lib/nav'
import { useFocus } from '../lib/focus'
import { addDays, dayKey, fmtMinutes, greeting, pick, clockIn } from '../lib/util'
import { EnergyPicker } from '../components/bits'
import { DayDial } from '../components/DayDial'
import { PromoteDialog } from '../components/BigThree'
import { CarryPrompt, TaskRow } from '../components/TaskRow'
import { ReorderList } from '../components/ReorderList'
import { Timeline } from '../components/Timeline'
import { useCalendar, type CalEvent } from '../lib/calendar'
import { Dialog } from '../components/Dialog'
import { useNow } from '../lib/now'
import { PageHelp } from '../components/Tour'

/** A remembered per-device choice. Storage can be blocked (private mode), so never rely on it. */
function useLocal(key: string, initial: string): [string, (v: string) => void] {
  const [v, setV] = useState(() => {
    try {
      return localStorage.getItem(key) ?? initial
    } catch {
      return initial
    }
  })
  return [
    v,
    (next: string) => {
      setV(next)
      try {
        localStorage.setItem(key, next)
      } catch {
        /* fine: it just won't be remembered */
      }
    },
  ]
}

/** Waiting tasks whose follow-up day has come: "is it here yet?" — never a nag, one tap either way. */
function FollowUps({ tasks, today }: { tasks: Task[]; today: string }) {
  const planForToday = useStore((s) => s.planForToday)
  const updateTask = useStore((s) => s.updateTask)
  const openTask = useUI((s) => s.openTask)
  if (!tasks.length) return null
  return (
    <section className="section">
      <div className="section-head">
        <h2>
          <Hourglass size={18} className="accent" /> Time to check in
        </h2>
        <span className="muted small">You were waiting on these</span>
      </div>
      <div className="list">
        {tasks.map((t) => (
          <div key={t.id} className="carry">
            <button className="linklike" onClick={() => openTask(t.id)}>
              {t.title}
              {t.waitingOn && <span className="muted small"> · waiting on {t.waitingOn}</span>}
            </button>
            <div className="row gap">
              <button className="btn btn-sm" onClick={() => planForToday(t.id)} title="It’s ready: put it on today">
                Ready now
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => updateTask(t.id, { followUp: addDays(today, 3) })} title="Check again in 3 days">
                Still waiting
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

/** On her chosen day, a gentle offer of the weekly review. Skippable, never counted. */
function ReviewNudge({ today }: { today: string }) {
  const day = useStore((s) => s.settings.reviewDay)
  // Finished counts even with nothing written, so the nudge never asks twice.
  const done = useStore((s) => reviewWeek(today) in (s.reviews ?? {}))
  const [skipped, setSkipped] = useLocal(`adhdial-review-skip-${reviewWeek(today)}`, '')
  if (day == null || weekdayOf(today) !== day || done || skipped) return null
  return (
    <div className="letter nudge">
      <span className="eyebrow">
        <Compass size={14} /> Weekly review
      </span>
      <p>About ten minutes to look back, tidy up and choose what next week is about. Only if you feel like it.</p>
      <div className="row gap">
        <a className="btn btn-sm btn-primary" href="#/review">
          Start
        </a>
        <button className="btn btn-sm btn-ghost" onClick={() => setSkipped('1')}>
          Not this week
        </button>
      </div>
    </div>
  )
}

const hm = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** "Next: Standup in 25 min" — turns the calendar into a felt sense of time. */
function NextEvent({ events }: { events: CalEvent[] }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const timed = events.filter((e) => !e.allDay)
  const current = timed.find((e) => +new Date(e.start) <= now && +new Date(e.end) > now)
  const next = timed.find((e) => +new Date(e.start) > now)
  if (!current && !next) return null
  const mins = next ? Math.round((+new Date(next.start) - now) / 60_000) : 0
  const until = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins} min`
  return (
    <div className="next-event">
      <CalendarDays size={18} />
      {current && <span>Now: {current.title} (until {hm(current.end)})</span>}
      {next && (
        <span>
          {current ? 'Then' : 'Next'}: {next.title} at {hm(next.start)} · <span className={mins <= 15 ? 'soon' : ''}>in {until}</span>
          {!current && mins >= 20 && <span className="muted"> — room for a {Math.min(mins - 5, 45)}-min focus block</span>}
        </span>
      )}
    </div>
  )
}

function CalendarCard({ events, now, stale }: { events: CalEvent[]; now: number; stale: boolean }) {
  return (
    <section className="card">
      <h3>
        <CalendarDays size={16} /> Calendar
      </h3>
      {stale && <p className="muted small">Couldn’t refresh your calendar just now — showing what we had.</p>}
      {events.length === 0 ? (
        <p className="muted small">{stale ? 'No events loaded.' : 'Nothing scheduled. Wide open.'}</p>
      ) : (
        <ul className="events">
          {events.map((e) => {
            const past = +new Date(e.end) <= now
            const live = !past && +new Date(e.start) <= now
            return (
              <li key={e.id} className={past ? 'past' : live ? 'now' : ''}>
                <time>{e.allDay ? 'All day' : hm(e.start)}</time>
                <span>{e.title}</span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

const MOODS = [
  { emoji: '😣', label: 'Rough' },
  { emoji: '😕', label: 'Low' },
  { emoji: '😐', label: 'Okay' },
  { emoji: '🙂', label: 'Good' },
  { emoji: '😄', label: 'Great' },
] as const
type Mood = 1 | 2 | 3 | 4 | 5

function Clock() {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="clock" aria-label="Current time">
      <span className="clock-time">{now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
      <span className="clock-date">{now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
    </div>
  )
}

/**
 * The check-in is one tap, not a form: tapping a battery level checks you in, so Today opens on
 * the work. Mood and "one win" are optional extras behind a toggle, and every part can be
 * changed later in the day, because energy changes.
 */
function CheckInStrip({ today }: { today: string }) {
  const check = useStore((s) => s.checkIns[today])
  const checkIn = useStore((s) => s.checkIn)
  const [open, setOpen] = useState(false)
  // Extras chosen before the first tap are kept until a battery level is picked.
  const [draftMood, setDraftMood] = useState<Mood>(3)
  // The win field is controlled: while untouched it follows the saved value (another device may
  // change it); once edited, the edit is kept until it's saved on blur or Enter.
  const [draftWin, setDraftWin] = useState('')
  const [winTouched, setWinTouched] = useState(false)
  const mood = check?.mood ?? draftMood
  const win = check && !winTouched ? check.intention : draftWin
  const save = (patch: Partial<{ energy: Energy; mood: Mood; intention: string }>) => {
    const energy = patch.energy ?? check?.energy
    if (!energy) return
    checkIn({ energy, mood: patch.mood ?? mood, intention: (patch.intention ?? win).trim() })
  }
  const moodKeys = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    const d = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0
    if (!d) return
    ev.preventDefault()
    const next = (((mood - 1 + d + 5) % 5) + 1) as Mood
    setMood(next)
    ;(ev.currentTarget.querySelector(`[data-mood="${next}"]`) as HTMLElement | null)?.focus()
  }
  const setMood = (m: Mood) => (check ? save({ mood: m }) : setDraftMood(m))

  return (
    <section className={`checkin-strip ${check ? 'is-in' : ''}`} data-tour="checkin" aria-label="Check-in">
      <div className="checkin-row">
        <span className="checkin-q">{check ? 'Battery' : 'How’s your battery?'}</span>
        <EnergyPicker value={check?.energy ?? null} onChange={(e) => e && save({ energy: e })} />
        <button type="button" className="btn btn-sm btn-ghost checkin-more-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          {check ? <span aria-hidden="true">{MOODS[mood - 1].emoji}</span> : <Plus size={15} aria-hidden="true" />}
          {open ? 'Done' : 'Mood & one win'}
        </button>
      </div>
      {!check && <p className="checkin-hint">One tap checks you in. It helps ADHDial suggest the right kind of work.</p>}
      {check?.intention && !open && <p className="intention">🎯 {check.intention}</p>}
      {open && (
        <div className="checkin-more">
          <div className="field">
            <span id="mood-label">Mood</span>
            <div className="moods" role="radiogroup" aria-labelledby="mood-label" onKeyDown={moodKeys}>
              {MOODS.map((m, i) => {
                const v = (i + 1) as Mood
                return (
                  <button
                    key={m.label}
                    type="button"
                    role="radio"
                    data-mood={v}
                    aria-checked={mood === v}
                    aria-label={m.label}
                    title={m.label}
                    tabIndex={mood === v ? 0 : -1}
                    className={mood === v ? 'on' : ''}
                    onClick={() => setMood(v)}
                  >
                    <span aria-hidden="true">{m.emoji}</span>
                  </button>
                )
              })}
              <span className="mood-word">{MOODS[mood - 1].label}</span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="intent">If today only had one win, it would be…</label>
            <input
              id="intent"
              value={win}
              placeholder="optional"
              onChange={(e) => {
                setDraftWin(e.target.value)
                setWinTouched(true)
              }}
              onBlur={() => {
                if (!check || !winTouched) return
                if (draftWin.trim() !== check.intention) save({ intention: draftWin })
                setWinTouched(false)
              }}
              onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
            />
          </div>
          {!check && <p className="checkin-hint">Pick a battery level above to save these.</p>}
        </div>
      )}
    </section>
  )
}

/**
 * "Pick for me": a random one of the few best-ranked tasks, ranked exactly like the assistant's
 * suggest_next. Today's plan first; when nothing is planned, Up next.
 */
function Picker({ today, energy, onClose }: { today: string; energy: Energy | null; onClose: () => void }) {
  const setFocusTask = useFocus((s) => s.setTask)
  const choose = (not?: string) => {
    const pool = pickPool(getData(), today, energy)
    return pick(pool.length > 1 ? pool.filter((t) => t.id !== not) : pool)
  }
  const [choice, setChoice] = useState<Task | undefined>(() => choose())
  if (!choice)
    return (
      <Dialog onClose={onClose}>
          <h2>Nothing on deck</h2>
          <p className="muted">Nothing is ready to pick from yet. Add something for today, or enjoy the free time.</p>
          <button className="btn" onClick={onClose}>
            OK
          </button>
      </Dialog>
    )
  return (
    <Dialog onClose={onClose} className="pick">
        <p className="eyebrow">How about…</p>
        <h2>{choice.title}</h2>
        {choice.steps.find((s) => !s.done) && (
          <p className="muted">First tiny step: {choice.steps.find((s) => !s.done)!.text}</p>
        )}
        <div className="row gap wrap center">
          <button
            className="btn btn-primary"
            onClick={() => {
              setFocusTask(choice.id)
              onClose()
              go('focus')
            }}
          >
            <Play size={16} /> Let’s go
          </button>
          <button className="btn" onClick={() => setChoice(choose(choice.id))}>
            <Dices size={16} /> Another
          </button>
        </div>
    </Dialog>
  )
}

export function Today() {
  const now = useNow()
  const tasks = useStore((s) => s.tasks)
  const settings = useStore((s) => s.settings)
  const today = dayKey(new Date(now))
  const check = useStore((s) => s.checkIns[today])
  const lastNote = useStore((s) => s.shutdowns[addDays(today, -1)])
  const addTask = useStore((s) => s.addTask)
  const planForToday = useStore((s) => s.planForToday)
  const unplan = useStore((s) => s.unplan)
  const carryForward = useStore((s) => s.carryForward)
  const openTask = useUI((s) => s.openTask)
  const [title, setTitle] = useState('')
  const [picking, setPicking] = useState(false)
  const [promoting, setPromoting] = useState(false)
  const [mode, setMode] = useLocal('adhdial-today-view', 'list')
  const cal = useCalendar(today)
  const weekIntention = useStore((s) => s.reviews?.[weekOf(today)])

  const { big, rest, carried, doneToday, quickWins, followUps } = useMemo(() => {
    const planned = tasks.filter((t) => t.plannedFor === today && t.status !== 'done' && t.status !== 'waiting').sort(byOrder)
    return {
      big: planned.filter((t) => t.big),
      rest: planned.filter((t) => !t.big),
      followUps: tasks.filter((t) => t.status === 'waiting' && t.followUp && t.followUp <= today).sort((a, b) => a.followUp!.localeCompare(b.followUp!)),
      carried: tasks.filter((t) => t.plannedFor && t.plannedFor < today && t.status !== 'done' && t.status !== 'waiting'),
      doneToday: tasks.filter((t) => t.doneAt && dayKey(new Date(t.doneAt)) === today),
      quickWins: tasks
        .filter((t) => t.status === 'next' && t.plannedFor !== today && !isSnoozed(t, today) && t.energy === 'low' && (t.estimate ?? 99) <= 15)
        .slice(0, 3),
    }
  }, [tasks, today])

  // A plan day that came and went counts as a carry, even if Wind Down was skipped. Once per day.
  useEffect(() => {
    for (const t of carried) if (t.carriedFrom !== t.plannedFor) carryForward(t.id)
  }, [carried, carryForward])

  const plannedMin = [...big, ...rest].reduce((a, t) => a + Math.max(0, (t.estimate ?? 0) - t.spent), 0)
  const unestimated = [...big, ...rest].filter((t) => t.estimate == null).length
  const emptySlots = Math.max(0, settings.bigLimit - big.length)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const t = title.trim()
    if (!t) return
    addTask({ title: t, status: 'next', plannedFor: today })
    setTitle('')
  }

  return (
    <div className="page today">
      <header className="page-head">
        <div>
          <p className="eyebrow">{greeting()}{settings.name ? `, ${settings.name}` : ''}</p>
          <div className="title-row">
            <h1>Today</h1>
            <PageHelp view="today" name="Today" />
          </div>
        </div>
        <Clock />
      </header>

      {/* keyed by day: drafts from yesterday never carry into today's check-in */}
      <CheckInStrip key={today} today={today} />

      {cal.available && <NextEvent events={cal.events} />}

      <ReviewNudge today={today} />
      {weekIntention && (
        <p className="week-intention">
          <Compass size={15} aria-hidden="true" /> <span className="muted">This week:</span> {weekIntention}
        </p>
      )}

      {lastNote && (
        <div className="letter">
          <span className="eyebrow">💌 From yesterday-you</span>
          <p>{lastNote}</p>
        </div>
      )}

      <div className="seg today-mode" role="radiogroup" aria-label="Show today as">
        <button role="radio" aria-checked={mode !== 'timeline'} className={`seg-btn ${mode !== 'timeline' ? 'on' : ''}`} onClick={() => setMode('list')}>
          <List size={16} /> List
        </button>
        <button role="radio" aria-checked={mode === 'timeline'} className={`seg-btn ${mode === 'timeline' ? 'on' : ''}`} onClick={() => setMode('timeline')}>
          <Rows3 size={16} /> Timeline
        </button>
      </div>

      <div className="today-grid">
        <div>
          {mode === 'timeline' && (
            <section className="section">
              <div className="row gap">
                <form className="add-row grow" onSubmit={submit}>
                  <Plus size={18} />
                  <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add something for today…" aria-label="Add something for today" />
                </form>
                <button className="btn btn-sm" onClick={() => setPicking(true)}>
                  <Dices size={15} /> Pick for me
                </button>
              </div>
              <Timeline tasks={[...big, ...rest]} events={cal.available ? cal.events : []} now={now} />
            </section>
          )}
          <FollowUps tasks={followUps} today={today} />
          {mode !== 'timeline' && (
          <>
          <section className="section" data-tour="big3">
            <div className="section-head">
              <h2>
                <Star size={18} className="accent" /> Big {settings.bigLimit}
              </h2>
              <span className="muted small">What actually matters today</span>
            </div>
            <div className="big-list">
              <ReorderList tasks={big} label={`Big ${settings.bigLimit}`}>
                {(t) => <TaskRow task={t} />}
              </ReorderList>
              {Array.from({ length: emptySlots }).map((_, i) =>
                rest.length > 0 ? (
                  <button key={i} type="button" className="slot slot-btn" onClick={() => setPromoting(true)}>
                    <Star size={16} aria-hidden="true" /> Choose one of today’s tasks for this slot
                  </button>
                ) : (
                  <div key={i} className="slot">
                    Empty slot. Add something below, then tap its ☆.
                  </div>
                ),
              )}
            </div>
          </section>

          <section className="section">
            <div className="section-head">
              <h2>Also today</h2>
              <button className="btn btn-sm" onClick={() => setPicking(true)}>
                <Dices size={15} /> Pick for me
              </button>
            </div>
            <form className="add-row" onSubmit={submit}>
              <Plus size={18} />
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add something for today…" aria-label="Add something for today" />
            </form>
            <div data-tour="today-list">
              <ReorderList tasks={rest} label="Also today">
                {(t) => <TaskRow task={t} />}
              </ReorderList>
            </div>
            {plannedMin > 0 && (
              <p className={`load ${plannedMin > 300 ? 'heavy' : ''}`}>
                Planned: <b>{fmtMinutes(plannedMin)}</b>
                {unestimated > 0 && <> + {unestimated} without a time</>} · done around <b>{clockIn(plannedMin)}</b> if you start now.
                {plannedMin > 300 && ' That’s a lot for one day. Moving something to tomorrow is planning, not failing.'}
              </p>
            )}
          </section>
          </>
          )}

          {carried.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h2>Came along from before</h2>
                <span className="muted small">No guilt. Keep it, or let it wait.</span>
              </div>
              <div className="list">
                {carried.map((t) => (
                  <div key={t.id} className="carry">
                    <button className="linklike" onClick={() => openTask(t.id)}>
                      {t.title}
                    </button>
                    <div className="row gap">
                      <button className="btn btn-sm" onClick={() => planForToday(t.id)}>
                        Today
                      </button>
                      <button className="btn btn-sm btn-ghost" onClick={() => unplan(t.id)}>
                        Later
                      </button>
                    </div>
                    <CarryPrompt task={t} today={today} />
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="today-side">
          {(plannedMin > 0 || unestimated > 0) && (
            <DayDial today={today} now={now} plannedMin={plannedMin} untimed={unestimated} />
          )}

          {cal.available && <CalendarCard events={cal.events} now={now} stale={cal.stale} />}

          {check?.energy === 'low' && quickWins.length > 0 && (
            <section className="card">
              <h3>
                <Sparkles size={16} className="accent" /> Low-battery wins
              </h3>
              <p className="muted small">Small, easy, still counts.</p>
              <div className="list">
                {quickWins.map((t) => (
                  <TaskRow key={t.id} task={t} compact showPlan />
                ))}
              </div>
            </section>
          )}

          {doneToday.length > 0 && (
            <section className="card">
              <h3>✨ Done today</h3>
              <div className="list">
                {doneToday.map((t) => (
                  <TaskRow key={t.id} task={t} compact />
                ))}
              </div>
            </section>
          )}

          <section className="card tip">
            <h3>Feeling stuck?</h3>
            <ul>
              <li>Open a task and write the tiniest possible first step.</li>
              <li>Start a 10-minute focus — you can stop after that.</li>
              <li>Hit <b>Pick for me</b> to skip the decision.</li>
            </ul>
          </section>
        </aside>
      </div>

      {promoting && <PromoteDialog tasks={rest} onClose={() => setPromoting(false)} />}
      {picking && <Picker today={today} energy={check?.energy ?? null} onClose={() => setPicking(false)} />}
    </div>
  )
}
