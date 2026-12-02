import { useStore } from '../store'
import { clockIn, fmtMinutes } from '../lib/util'

/** Minutes from `now` to the end of her day (Settings → day ends at), on the plan day `today`. */
function minutesLeftToday(today: string, endHour: number, now: number): number {
  const end = new Date(`${today}T00:00:00`)
  end.setHours(endHour, 0, 0, 0)
  return Math.round((+end - now) / 60_000)
}

const R = 92
const C = 110

function wedge(fraction: number): string | 'full' | '' {
  if (fraction >= 0.997) return 'full'
  if (fraction <= 0) return ''
  const a = fraction * 2 * Math.PI
  const x = C + R * Math.sin(a)
  const y = C - R * Math.cos(a)
  return `M ${C} ${C} L ${C} ${C - R} A ${R} ${R} 0 ${a > Math.PI ? 1 : 0} 1 ${x} ${y} Z`
}

/**
 * The day as a dial: the whole face is the time left in her day, the wedge is the work she
 * planned. One reading answers "does today fit?" — the same idea as the Focus timer, where
 * the coloured wedge is the time. Never a score: it says nothing about what's done.
 */
export function DayDial({
  today,
  now,
  plannedMin,
  untimed,
}: {
  today: string
  now: number
  plannedMin: number
  untimed: number
}) {
  const endHour = useStore((s) => s.settings.dayEndsAt)
  const left = minutesLeftToday(today, endHour, now)

  if (left <= 0)
    return (
      <section className="card day-dial-card">
        <h3>Your day</h3>
        <p className="muted small">Your planned hours are over. Whatever’s left can come along tomorrow.</p>
      </section>
    )

  const over = plannedMin > left
  const fraction = over ? 1 : plannedMin / left
  const path = wedge(fraction)
  const hours = Math.min(24, Math.ceil(left / 60))
  const label = plannedMin > 0 ? fmtMinutes(plannedMin) : `${untimed}`
  const sub =
    plannedMin > 0 ? (
      <>
        planned
        <br />
        of {fmtMinutes(left)} left
      </>
    ) : untimed === 1 ? (
      'task, no time yet'
    ) : (
      'tasks, no times yet'
    )
  const summary =
    plannedMin > 0
      ? `${fmtMinutes(plannedMin)} of work planned, ${fmtMinutes(left)} left in your day`
      : `${untimed} tasks planned without times, ${fmtMinutes(left)} left in your day`

  return (
    <section className="card day-dial-card" aria-label="Your day">
      <h3>Your day</h3>
      <div className={`day-dial ${over ? 'over' : ''}`}>
        <svg viewBox="0 0 220 220" role="img" aria-label={summary}>
          <circle cx={C} cy={C} r={R + 10} className="dial-face" />
          {Array.from({ length: hours }).map((_, i) => {
            // one tick per hour still to come, so the face reads as real time
            const ang = ((i * 60) / left) * 2 * Math.PI
            return (
              <line
                key={i}
                x1={C + (R + 7) * Math.sin(ang)}
                y1={C - (R + 7) * Math.cos(ang)}
                x2={C + (R + 1) * Math.sin(ang)}
                y2={C - (R + 1) * Math.cos(ang)}
                className="tick"
              />
            )
          })}
          {path === 'full' ? <circle cx={C} cy={C} r={R} className="dial-wedge" /> : path && <path d={path} className="dial-wedge" />}
          <circle cx={C} cy={C} r={58} className="dial-hub" />
        </svg>
        <div className="dial-center" aria-hidden="true">
          <div className="day-dial-time">{label}</div>
          <div className="dial-sub">{sub}</div>
        </div>
      </div>
      <p className="day-dial-note">
        {over ? (
          <>More than fits today. That’s planning, not failing: move something to tomorrow.</>
        ) : plannedMin > 0 ? (
          <>
            Done around <b>{clockIn(plannedMin)}</b> if you start now
            {untimed > 0 && <> · {untimed} without a time</>}.
          </>
        ) : (
          <>Add rough times and they’ll show up on the dial.</>
        )}
      </p>
    </section>
  )
}
