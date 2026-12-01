import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Dices, Play, Plus, Sparkles, Star } from 'lucide-react'
import { getData, useStore, type Energy, type Task } from '../store'
import { pickPool } from '../../shared/model'
import { go, useUI } from '../lib/nav'
import { useFocus } from '../lib/focus'
import { addDays, dayKey, fmtMinutes, greeting, pick, clockIn } from '../lib/util'
import { ENERGY, EnergyPicker, Ring } from '../components/bits'
import { CarryPrompt, TaskRow } from '../components/TaskRow'
import { useCalendar, type CalEvent } from '../lib/calendar'
import { Dialog } from '../components/Dialog'
import { useNow } from '../lib/now'
import { PageHelp } from '../components/Tour'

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

const MOODS = ['😣', '😕', '😐', '🙂', '😄'] as const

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

function CheckInCard() {
  const checkIn = useStore((s) => s.checkIn)
  const [energy, setEnergy] = useState<Energy | null>(null)
  const [mood, setMood] = useState<number | null>(null)
  const [intention, setIntention] = useState('')
  return (
    <section className="card checkin" data-tour="checkin">
      <h2>Quick check-in</h2>
      <p className="muted">No right answers. This just helps ADHDial suggest the right kind of work.</p>
      <div className="field">
        <label>How’s your battery right now?</label>
        <EnergyPicker value={energy} onChange={setEnergy} showHint />
      </div>
      <div className="field">
        <label>Mood</label>
        <div className="moods" role="radiogroup" aria-label="Mood">
          {MOODS.map((m, i) => (
            <button key={m} role="radio" aria-checked={mood === i + 1} className={mood === i + 1 ? 'on' : ''} onClick={() => setMood(i + 1)}>
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="intent">If today only had one win, it would be…</label>
        <input id="intent" value={intention} onChange={(e) => setIntention(e.target.value)} placeholder="optional" />
      </div>
      <button
        className="btn btn-primary"
        disabled={!energy}
        onClick={() => energy && checkIn({ energy, mood: (mood ?? 3) as 1 | 2 | 3 | 4 | 5, intention: intention.trim() })}
      >
        Dial in
      </button>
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
  const cal = useCalendar(today)

  const { big, rest, carried, doneToday, quickWins } = useMemo(() => {
    const planned = tasks.filter((t) => t.plannedFor === today && t.status !== 'done')
    return {
      big: planned.filter((t) => t.big),
      rest: planned.filter((t) => !t.big),
      carried: tasks.filter((t) => t.plannedFor && t.plannedFor < today && t.status !== 'done'),
      doneToday: tasks.filter((t) => t.doneAt && dayKey(new Date(t.doneAt)) === today),
      quickWins: tasks
        .filter((t) => t.status === 'next' && t.plannedFor !== today && t.energy === 'low' && (t.estimate ?? 99) <= 15)
        .slice(0, 3),
    }
  }, [tasks, today])

  // A plan day that came and went counts as a carry, even if Wind Down was skipped. Once per day.
  useEffect(() => {
    for (const t of carried) if (t.carriedFrom !== t.plannedFor) carryForward(t.id)
  }, [carried, carryForward])

  const plannedMin = [...big, ...rest].reduce((a, t) => a + Math.max(0, (t.estimate ?? 0) - t.spent), 0)
  const unestimated = [...big, ...rest].filter((t) => t.estimate == null).length
  const total = big.length + rest.length + doneToday.length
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

      {!check ? (
        <CheckInCard />
      ) : (
        <div className="checked-in" data-tour="checkin">
          <span className={`chip energy-${check.energy}`}>
            {(() => {
              const I = ENERGY[check.energy].Icon
              return <I size={14} />
            })()}{' '}
            {ENERGY[check.energy].label} energy
          </span>
          <span className="chip">{MOODS[check.mood - 1]}</span>
          {check.intention && <span className="intention">🎯 {check.intention}</span>}
        </div>
      )}

      {cal.available && <NextEvent events={cal.events} />}

      {lastNote && (
        <div className="letter">
          <span className="eyebrow">💌 From yesterday-you</span>
          <p>{lastNote}</p>
        </div>
      )}

      <div className="today-grid">
        <div>
          <section className="section" data-tour="big3">
            <div className="section-head">
              <h2>
                <Star size={18} className="accent" /> Big {settings.bigLimit}
              </h2>
              <span className="muted small">What actually matters today</span>
            </div>
            <div className="big-list">
              {big.map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
              {Array.from({ length: emptySlots }).map((_, i) => (
                <div key={i} className="slot">
                  <span>Empty slot — tap ☆ on a task below to promote it.</span>
                </div>
              ))}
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
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add something for today…" />
            </form>
            <div className="list" data-tour="today-list">
              {rest.map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
            </div>
            {plannedMin > 0 && (
              <p className={`load ${plannedMin > 300 ? 'heavy' : ''}`}>
                Planned: <b>{fmtMinutes(plannedMin)}</b>
                {unestimated > 0 && <> + {unestimated} un-timed</>} → if you started now and never stopped, you’d finish around{' '}
                <b>{clockIn(plannedMin)}</b>.
                {plannedMin > 300 && ' That’s a lot for one day — consider moving something to tomorrow. Future-you will thank you.'}
              </p>
            )}
          </section>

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
          <section className="card progress-card">
            <Ring value={total ? doneToday.length / total : 0} size={84} stroke={9} />
            <div>
              <div className="big-num">{doneToday.length}</div>
              <div className="muted">done today{total ? ` of ${total}` : ''}</div>
            </div>
          </section>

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

      {picking && <Picker today={today} energy={check?.energy ?? null} onClose={() => setPicking(false)} />}
    </div>
  )
}
