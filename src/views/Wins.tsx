import { useMemo } from 'react'
import { useStore } from '../store'
import { addDays, dayKey, fmtMinutes, prettyDay } from '../lib/util'
import { Empty } from '../components/bits'
import { useNow } from '../lib/now'
import { TaskRow } from '../components/TaskRow'
import { PageHelp } from '../components/Tour'

export function Wins() {
  const tasks = useStore((s) => s.tasks)
  const focusLog = useStore((s) => s.focusLog)
  const checkIns = useStore((s) => s.checkIns)
  const today = dayKey(new Date(useNow()))

  const data = useMemo(() => {
    const done = tasks.filter((t) => t.doneAt).sort((a, b) => b.doneAt! - a.doneAt!)
    const byDay = new Map<string, typeof done>()
    done.forEach((t) => {
      const k = dayKey(new Date(t.doneAt!))
      byDay.set(k, [...(byDay.get(k) ?? []), t])
    })
    const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13))
    const focusByDay = new Map<string, number>()
    focusLog.forEach((f) => {
      const k = dayKey(new Date(f.at))
      focusByDay.set(k, (focusByDay.get(k) ?? 0) + f.minutes)
    })
    const calibrated = done.filter((t) => t.estimate && t.spent > 0)
    const ratio = calibrated.length >= 3 ? calibrated.reduce((a, t) => a + t.spent / t.estimate!, 0) / calibrated.length : null
    const week = days.slice(-7)
    return {
      byDay,
      days,
      focusByDay,
      ratio,
      calibratedCount: calibrated.length,
      weekDone: week.reduce((a, d) => a + (byDay.get(d)?.length ?? 0), 0),
      weekFocus: week.reduce((a, d) => a + (focusByDay.get(d) ?? 0), 0),
      total: done.length,
      showedUp: days.filter((d) => byDay.has(d) || focusByDay.has(d) || checkIns[d]).length,
    }
  }, [tasks, focusLog, checkIns, today])

  const maxBar = Math.max(1, ...data.days.map((d) => data.byDay.get(d)?.length ?? 0))
  const dayEntries = [...data.byDay.entries()].slice(0, 10)

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Evidence that you’re doing great</p>
          <div className="title-row">
            <h1>Wins</h1>
            <PageHelp view="wins" name="Wins" />
          </div>
        </div>
      </header>

      <div className="stat-row">
        <div className="card stat">
          <div className="big-num">{data.weekDone}</div>
          <div className="muted small">things done this week</div>
        </div>
        <div className="card stat">
          <div className="big-num">{fmtMinutes(data.weekFocus)}</div>
          <div className="muted small">focused this week</div>
        </div>
        <div className="card stat">
          <div className="big-num">{data.showedUp}</div>
          <div className="muted small">of the last 14 days you showed up</div>
        </div>
        <div className="card stat">
          <div className="big-num">{data.total}</div>
          <div className="muted small">wins, all time</div>
        </div>
      </div>

      <section className="card">
        <h3>Last two weeks</h3>
        <div className="bars" role="img" aria-label="Tasks completed per day over the last 14 days">
          {data.days.map((d) => {
            const n = data.byDay.get(d)?.length ?? 0
            return (
              <div key={d} className={`bar-col ${d === today ? 'today' : ''}`} title={`${prettyDay(d)}: ${n} done`}>
                <span className="bar-n">{n || ''}</span>
                <div className="bar" style={{ height: `${(n / maxBar) * 100}%` }} />
                <span className="bar-label">{new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
              </div>
            )
          })}
        </div>
        <p className="muted small">No streaks to break here. Off days are part of the pattern, not a failure of it.</p>
      </section>

      <section className="card">
        <h3>⏱ Your time-estimate superpower</h3>
        {data.ratio ? (
          <p>
            Tasks usually take you about <b>{data.ratio.toFixed(1)}×</b> your guess
            {data.ratio > 1.2
              ? ' — totally normal (almost everyone underestimates). Try padding your estimates by that much.'
              : data.ratio < 0.8
                ? ' — you’re faster than you think! Give yourself credit.'
                : ' — you’re impressively well calibrated.'}
          </p>
        ) : (
          <p className="muted">
            Estimate a task, then use Focus on it. After a few ({data.calibratedCount}/3 so far), ADHDial will show how your guesses compare to reality — a gentle fix for time blindness.
          </p>
        )}
      </section>

      {dayEntries.length === 0 ? (
        <Empty emoji="🌱" title="Your wins will grow here">
          Every checked box lands here. Even the tiny ones. <i>Especially</i> the tiny ones.
        </Empty>
      ) : (
        dayEntries.map(([d, list]) => (
          <section key={d} className="section">
            <div className="section-head">
              <h2>{prettyDay(d)}</h2>
              <span className="muted small">
                {list.length} done{data.focusByDay.get(d) ? ` · ${fmtMinutes(data.focusByDay.get(d)!)} focused` : ''}
              </span>
            </div>
            <div className="list">
              {list.map((t) => (
                <TaskRow key={t.id} task={t} compact />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  )
}
