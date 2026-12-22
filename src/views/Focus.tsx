import { useEffect, useState } from 'react'
import { Coffee, Headphones, Maximize2, ParkingSquare, Pause, Play, Plus, Square, Volume2, VolumeX } from 'lucide-react'
import { useStore } from '../store'
import { useUI } from '../lib/nav'
import { fmtClock, remainingMs, useFocus } from '../lib/focus'
import { chime, noiseOn, startNoise, stopNoise } from '../lib/sound'
import { clockIn, dayKey, fmtMinutes } from '../lib/util'
import { isSnoozed } from '../../shared/model'
import { Checkbox } from '../components/TaskRow'
import { Dialog } from '../components/Dialog'
import { PageHelp } from '../components/Tour'
import { completeTask } from '../lib/undo'
import { askForNotifications, notify } from '../lib/notify'

const PRESETS = [5, 10, 15, 20, 25, 45]

/**
 * Time-Timer style dial: the coloured wedge *is* the time left.
 * Seeing time shrink is far easier for ADHD brains than reading digits.
 */
function Dial({ fraction, phase, label, sub }: { fraction: number; phase: string; label: string; sub: string }) {
  const r = 120
  const cx = 140
  const a = Math.max(0, Math.min(1, fraction)) * 2 * Math.PI
  const x = cx + r * Math.sin(a)
  const y = cx - r * Math.cos(a)
  const large = a > Math.PI ? 1 : 0
  const path =
    fraction >= 0.997
      ? 'full'
      : fraction <= 0
        ? ''
        : `M ${cx} ${cx} L ${cx} ${cx - r} A ${r} ${r} 0 ${large} 1 ${x} ${y} Z`
  return (
    <div className={`dial ${phase}`}>
      <svg viewBox="0 0 280 280" role="img" aria-label={`${label} remaining`}>
        <circle cx={cx} cy={cx} r={r + 10} className="dial-face" />
        {Array.from({ length: 60 }).map((_, i) => {
          const ang = (i / 60) * 2 * Math.PI
          const len = i % 5 === 0 ? 10 : 4
          return (
            <line
              key={i}
              x1={cx + (r + 8) * Math.sin(ang)}
              y1={cx - (r + 8) * Math.cos(ang)}
              x2={cx + (r + 8 - len) * Math.sin(ang)}
              y2={cx - (r + 8 - len) * Math.cos(ang)}
              className="tick"
            />
          )
        })}
        {path === 'full' ? <circle cx={cx} cy={cx} r={r} className="dial-wedge" /> : path && <path d={path} className="dial-wedge" />}
        <circle cx={cx} cy={cx} r={64} className="dial-hub" />
      </svg>
      <div className="dial-center">
        <div className="dial-time">{label}</div>
        <div className="dial-sub">{sub}</div>
      </div>
    </div>
  )
}

/** Runs everywhere (mounted in App) so the timer keeps working on other pages. */
export function useFocusEngine() {
  const logFocus = useStore((s) => s.logFocus)
  useEffect(() => {
    const t = setInterval(() => {
      const f = useFocus.getState()
      if (f.phase === 'idle' || !f.endsAt) return
      const left = remainingMs(f)
      if (!f.warned && f.phase === 'focus' && left <= 2 * 60_000 && f.total > 4 * 60_000) {
        f.setWarned()
        chime('warn') // transition warning: wrap-up time, not a cliff
      }
      if (left <= 0) {
        if (f.phase === 'focus') logFocus(f.taskId, Math.round(f.total / 60_000), f.blockId ?? undefined)
        chime('end')
        f.complete()
        if (document.hidden) {
          void notify(f.phase === 'focus' ? 'Focus block done 🎉' : 'Break’s over', 'Come back to ADHDial when you’re ready.', { tag: 'adhdial-focus', hash: '#/focus' })
        }
      }
    }, 500)
    return () => clearInterval(t)
  }, [logFocus])
}

export function Focus() {
  const f = useFocus()
  const tasks = useStore((s) => s.tasks)
  const settings = useStore((s) => s.settings)
  const { toggleStep, addTask, logFocus, updateTask } = useStore()
  const openTask = useUI((s) => s.openTask)
  const [, tick] = useState(0)
  const [minutes, setMinutes] = useState(settings.focusMinutes)
  const [thought, setThought] = useState('')
  const [noise, setNoise] = useState(noiseOn())
  const [leftOff, setLeftOff] = useState('')
  const [draftFor, setDraftFor] = useState(f.taskId)
  if (draftFor !== f.taskId) {
    // the breadcrumb draft belongs to one task; never carry it over to the next
    setDraftFor(f.taskId)
    setLeftOff('')
  }

  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 250)
    return () => clearInterval(t)
  }, [])

  const task = tasks.find((t) => t.id === f.taskId)
  const candidates = tasks.filter((t) => t.status !== 'done' && t.status !== 'inbox' && !isSnoozed(t, dayKey()))
  const todays = candidates.filter((t) => t.plannedFor === dayKey())
  const others = candidates.filter((t) => t.plannedFor !== dayKey())
  const left = remainingMs(f)
  const running = f.phase !== 'idle'
  const paused = f.pausedLeft != null
  const fraction = running ? left / Math.max(1, f.total) : 1
  const nextStep = task?.steps.find((s) => !s.done)

  const begin = (phase: 'focus' | 'break', m: number) => {
    askForNotifications()
    chime('start')
    f.start(phase, m)
  }

  const stopEarly = () => {
    if (f.phase === 'focus') {
      const spent = Math.round((f.total - left) / 60_000)
      if (spent >= 1) logFocus(f.taskId, spent, f.blockId ?? undefined)
    }
    f.stop()
  }

  return (
    <div className={`page focus-page ${running ? 'running' : ''}`}>
      <header className="page-head">
        <div>
          <p className="eyebrow">One thing at a time</p>
          <div className="title-row">
            <h1>Focus</h1>
            <PageHelp view="focus" name="Focus" />
          </div>
        </div>
        <button
          className="icon-btn"
          title="Full screen"
          aria-label="Full screen"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
        >
          <Maximize2 size={18} />
        </button>
      </header>

      <div className="focus-grid">
        <section className="focus-main">
          {task ? (
            <div className="focus-task">
              <Checkbox task={task} big />
              <div>
                <button className="focus-title linklike" onClick={() => openTask(task.id)}>
                  {task.title}
                </button>
                {task.leftOff && <div className="muted small">📍 Last time: {task.leftOff}</div>}
              </div>
            </div>
          ) : (
            <div className="focus-choose">
              <label htmlFor="ft">What are we focusing on?</label>
              <select id="ft" value="" onChange={(e) => f.setTask(e.target.value || null)}>
                <option value="">Just a timer (no task)</option>
                {todays.length > 0 && (
                  <optgroup label="Today">
                    {todays.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Everything else">
                  {others.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          )}

          <Dial
            fraction={fraction}
            phase={f.phase === 'break' ? 'break' : 'focus'}
            label={running ? fmtClock(left) : `${minutes}:00`}
            sub={
              running
                ? paused
                  ? 'paused'
                  : f.phase === 'break'
                    ? 'break · stretch, water, window'
                    : `until ${clockIn(left / 60_000)}`
                : `ends ~${clockIn(minutes)}`
            }
          />

          {!running ? (
            <>
              <div className="row gap wrap center">
                {PRESETS.map((m) => (
                  <button key={m} aria-pressed={minutes === m} className={`pill ${minutes === m ? 'on' : ''}`} onClick={() => setMinutes(m)}>
                    {m}m
                  </button>
                ))}
              </div>
              <div className="row gap wrap center">
                <button className="btn btn-primary btn-lg" onClick={() => begin('focus', minutes)}>
                  <Play size={20} /> Start {minutes} min
                </button>
                <button className="btn btn-lg" onClick={() => begin('break', settings.breakMinutes)}>
                  <Coffee size={18} /> Break
                </button>
              </div>
              {task && (
                <button className="linklike small center" onClick={() => f.setTask(null)}>
                  Switch task
                </button>
              )}
              <p className="muted small center">
                Can’t start? Pick 5 minutes. Permission to stop when it rings.
              </p>
            </>
          ) : (
            <div className="row gap wrap center">
              {paused ? (
                <button className="btn btn-primary btn-lg" onClick={f.resume}>
                  <Play size={20} /> Resume
                </button>
              ) : (
                <button className="btn btn-lg" onClick={f.pause}>
                  <Pause size={20} /> Pause
                </button>
              )}
              <button className="btn btn-lg" onClick={() => f.extend(5)}>
                <Plus size={18} /> 5 min
              </button>
              <button className="btn btn-lg btn-ghost" onClick={stopEarly}>
                <Square size={16} /> Stop
              </button>
            </div>
          )}
        </section>

        <aside className="focus-side">
          {task && (
            <section className="card">
              <h2 className="card-title">Steps</h2>
              {nextStep && (
                <p className="next-step">
                  <span className="eyebrow">Just do this</span>
                  {nextStep.text}
                </p>
              )}
              <ul className="steps">
                {task.steps.map((s) => (
                  <li key={s.id} className={s.done ? 'done' : ''}>
                    <label>
                      <input type="checkbox" checked={s.done} onChange={() => toggleStep(task.id, s.id)} />
                      <span>{s.text}</span>
                    </label>
                  </li>
                ))}
              </ul>
              {task.steps.length === 0 && (
                <button className="linklike small" onClick={() => openTask(task.id)}>
                  + Break it into tiny steps
                </button>
              )}
              {task.spent > 0 && <p className="muted small">Time in so far: {fmtMinutes(task.spent)}{task.estimate ? ` of ~${fmtMinutes(task.estimate)}` : ''}</p>}
            </section>
          )}

          <section className="card">
            <h2 className="card-title">
              <ParkingSquare size={16} /> Thought parking lot
            </h2>
            <p className="muted small">Random thought? Park it here and keep going. It’ll wait in your Brain Dump.</p>
            <form
              className="inline-add"
              onSubmit={(e) => {
                e.preventDefault()
                const t = thought.trim()
                if (!t) return
                addTask({ title: t, status: 'inbox' })
                f.park(t)
                setThought('')
              }}
            >
              <Plus size={16} />
              <input value={thought} onChange={(e) => setThought(e.target.value)} placeholder="e.g. text mom back" aria-label="Park a thought" />
            </form>
            {f.parking.length > 0 && (
              <ul className="parked">
                {f.parking.slice(-5).map((p, i) => (
                  <li key={i}>🅿️ {p}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="card">
            <h2 className="card-title">
              <Headphones size={16} /> Atmosphere
            </h2>
            <button
              className={`btn btn-block ${noise ? 'btn-on' : ''}`}
              onClick={() => {
                if (noise) stopNoise()
                else startNoise()
                setNoise(!noise)
              }}
            >
              {noise ? <Volume2 size={16} /> : <VolumeX size={16} />} Brown noise {noise ? 'on' : 'off'}
            </button>
            <div className={`buddy ${running && !paused ? 'active' : ''}`}>
              <span className="buddy-orb" aria-hidden="true" />
              <span className="small">
                {running && !paused ? 'Your focus buddy is working right alongside you.' : 'Your focus buddy is ready when you are.'}
              </span>
            </div>
          </section>
        </aside>
      </div>

      {f.finished && (
        <Dialog
          onClose={() => {
            if (task && leftOff.trim()) updateTask(task.id, { leftOff: leftOff.trim() })
            setLeftOff('')
            f.ack()
          }}
        >
            {f.finished === 'focus' ? (
              <>
                <p className="eyebrow">Block complete</p>
                <h2>You showed up. That’s the hard part. 🎉</h2>
                {task && task.status !== 'done' && (
                  <div className="field">
                    <label htmlFor="lo">📍 Where did you leave off? (for future-you)</label>
                    <input id="lo" value={leftOff} onChange={(e) => setLeftOff(e.target.value)} placeholder="optional breadcrumb" />
                  </div>
                )}
                <div className="row gap wrap center">
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      if (task && leftOff.trim()) updateTask(task.id, { leftOff: leftOff.trim() })
                      setLeftOff('')
                      f.ack()
                      begin('break', settings.breakMinutes)
                    }}
                  >
                    <Coffee size={16} /> {settings.breakMinutes}-min break
                  </button>
                  <button
                    className="btn"
                    onClick={() => {
                      if (task && leftOff.trim()) updateTask(task.id, { leftOff: leftOff.trim() })
                      setLeftOff('')
                      f.ack()
                      begin('focus', 10)
                    }}
                  >
                    Keep going 10 more
                  </button>
                  {task && task.status !== 'done' && (
                    <button
                      className="btn"
                      onClick={() => {
                        completeTask(task.id, { big: true, patch: { leftOff: '' } })
                        f.ack()
                        f.setTask(null)
                        setLeftOff('')
                      }}
                    >
                      ✓ Task’s done!
                    </button>
                  )}
                  <button
                    className="btn btn-ghost"
                    onClick={() => {
                      if (task && leftOff.trim()) updateTask(task.id, { leftOff: leftOff.trim() })
                      setLeftOff('')
                      f.ack()
                    }}
                  >
                    I’m done for now
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="eyebrow">Break’s over</p>
                <h2>Ready to dial back in?</h2>
                {nextStep && <p className="muted">Next tiny step: {nextStep.text}</p>}
                <div className="row gap wrap center">
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      f.ack()
                      begin('focus', minutes)
                    }}
                  >
                    <Play size={16} /> Another {minutes} min
                  </button>
                  <button className="btn btn-ghost" onClick={f.ack}>
                    Not yet
                  </button>
                </div>
              </>
            )}
        </Dialog>
      )}
    </div>
  )
}
