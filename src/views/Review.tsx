import { useMemo, useState } from 'react'
import { ArrowUpRight, Compass, Plus, Trash2 } from 'lucide-react'
import { addDays as addDayKeys, byOrder, CARRY_PROMPT_AT, carryCount, isSnoozed, reviewWeek, weekOf } from '../../shared/model'
import { useStore } from '../store'
import { go, useUI } from '../lib/nav'
import { celebrate } from '../lib/sound'
import { dayKey, fmtMinutes, prettyDay } from '../lib/util'
import { useNow } from '../lib/now'
import { CarryPrompt } from '../components/TaskRow'
import { PageHelp } from '../components/Tour'
import { letGoTask } from '../lib/undo'

/** One project's line: its "why", and the next step (or a box to add one). */
function ProjectCheck({ id }: { id: string }) {
  const project = useStore((s) => s.projects.find((p) => p.id === id))
  const next = useStore((s) => s.tasks.filter((t) => t.projectId === id && (t.status === 'next' || t.status === 'doing') && !isSnoozed(t, dayKey())).sort(byOrder)[0])
  const { updateProject, addTask } = useStore()
  const openTask = useUI((s) => s.openTask)
  const [step, setStep] = useState('')
  if (!project) return null
  return (
    <div className="card review-project">
      <a href={`#/projects/${project.id}`} className="row gap">
        <span aria-hidden="true">{project.emoji}</span> <b>{project.name}</b>
      </a>
      <label className="field">
        <span className="small">Why it matters</span>
        <input value={project.why} onChange={(e) => updateProject(project.id, { why: e.target.value })} placeholder="Still true? A few words is enough." />
      </label>
      {next ? (
        <p className="small">
          Next step:{' '}
          <button className="linklike" onClick={() => openTask(next.id)}>
            {next.title}
          </button>
        </p>
      ) : (
        <form
          className="inline-add"
          onSubmit={(e) => {
            e.preventDefault()
            if (step.trim()) addTask({ title: step.trim(), status: 'next', projectId: project.id })
            setStep('')
          }}
        >
          <Plus size={16} />
          <input value={step} onChange={(e) => setStep(e.target.value)} placeholder="No next step yet. What’s one?" aria-label={`Next step for ${project.name}`} />
        </form>
      )}
      <button className="btn btn-sm btn-ghost" onClick={() => updateProject(project.id, { archived: true })} title="Put it away; nothing is deleted">
        Not right now: archive it
      </button>
    </div>
  )
}

/**
 * A weekly look back and ahead, about ten minutes: wins, Someday, each project's next step and
 * why, the things that keep being carried, and what next week is about. Never a streak.
 */
export function Review() {
  const now = useNow()
  const today = dayKey(new Date(now))
  const tasks = useStore((s) => s.tasks)
  const focusLog = useStore((s) => s.focusLog)
  const projects = useStore((s) => s.projects)
  const week = reviewWeek(today)
  const saved = useStore((s) => s.reviews?.[week])
  const last = useStore((s) => s.reviews?.[weekOf(today)])
  const { updateTask, planForToday, saveReview } = useStore()
  const [kept, setKept] = useState<Set<string>>(new Set())
  const [intent, setIntent] = useState(saved ?? '')
  const [done, setDone] = useState(false)

  const since = now - 7 * 86_400_000
  const wins = useMemo(() => tasks.filter((t) => t.doneAt && t.doneAt >= since).sort((a, b) => b.doneAt! - a.doneAt!), [tasks, since])
  const focus = focusLog.filter((f) => f.at >= since).reduce((a, f) => a + f.minutes, 0)
  const someday = tasks.filter((t) => t.status === 'someday' && !kept.has(t.id)).sort(byOrder)
  const somedayTotal = tasks.filter((t) => t.status === 'someday').length
  const carried = tasks.filter((t) => t.status !== 'done' && carryCount(t, today) >= CARRY_PROMPT_AT)
  const waiting = tasks.filter((t) => t.status === 'waiting')
  const active = projects.filter((p) => !p.archived)
  const nextWeek = week !== weekOf(today)

  if (done)
    return (
      <div className="page center-page">
        <div className="shutdown-done">
          <Compass size={48} className="accent" />
          <h1>Week reviewed.</h1>
          <p>Loose ends are tied off and you know what {nextWeek ? 'next week' : 'this week'} is about. That’s plenty.</p>
          <button className="btn" onClick={() => go('today')}>
            Back to Today
          </button>
        </div>
      </div>
    )

  return (
    <div className="page narrow">
      <header className="page-head">
        <div>
          <p className="eyebrow">About ten minutes, once a week</p>
          <div className="title-row">
            <h1>Weekly review</h1>
            <PageHelp view="review" name="Weekly review" />
          </div>
        </div>
      </header>

      <ol className="ritual">
        <li>
          <h2>Look what this week held</h2>
          {wins.length ? (
            <>
              <p className="muted small">
                {wins.length} done{focus > 0 && <>, {fmtMinutes(focus)} of focus</>} in the last 7 days.
              </p>
              <ul className="win-list">
                {wins.slice(0, 12).map((t) => (
                  <li key={t.id}>✓ {t.title}</li>
                ))}
              </ul>
              {wins.length > 12 && <p className="muted small">…and {wins.length - 12} more. See Wins for all of them.</p>}
            </>
          ) : (
            <p className="muted">Nothing ticked off this week? Weeks like that happen. Rest, recovery and the things that never made it onto a list count too.</p>
          )}
          {last && nextWeek && <p className="muted small">This week you said it was about: “{last}”</p>}
        </li>

        <li>
          <h2>Someday: keep or let go?</h2>
          {somedayTotal === 0 ? (
            <p className="muted">Nothing parked. 🙌</p>
          ) : someday.length === 0 ? (
            <p className="muted">All looked at. Whatever stayed is still parked, not forgotten.</p>
          ) : (
            <div className="list">
              {someday.map((t) => (
                <div key={t.id} className="carry">
                  <span>{t.title}</span>
                  <div className="row gap">
                    <button className="btn btn-sm btn-ghost" onClick={() => setKept(new Set([...kept, t.id]))} title="Leave it parked">
                      Keep
                    </button>
                    <button className="btn btn-sm" onClick={() => updateTask(t.id, { status: 'next' })} title="Move it to Up next">
                      Bring it back <ArrowUpRight size={14} />
                    </button>
                    <button className="icon-btn subtle" aria-label={`Let go of “${t.title}”`} title="Let it go" onClick={() => letGoTask(t.id)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </li>

        <li>
          <h2>Each project: still why, and what’s next?</h2>
          {active.length === 0 ? (
            <p className="muted">No active projects. That’s allowed.</p>
          ) : (
            <div className="review-projects">
              {active.map((p) => (
                <ProjectCheck key={p.id} id={p.id} />
              ))}
            </div>
          )}
        </li>

        <li>
          <h2>Stuck, or waiting on someone</h2>
          {carried.length === 0 && waiting.length === 0 ? (
            <p className="muted">Nothing is stuck. 🙌</p>
          ) : (
            <div className="list">
              {carried.map((t) => (
                <div key={t.id} className="carry">
                  <span>{t.title}</span>
                  <CarryPrompt task={t} today={today} />
                </div>
              ))}
              {waiting.map((t) => (
                <div key={t.id} className="carry">
                  <span>
                    {t.title}
                    <span className="muted small">
                      {' '}
                      · waiting{t.waitingOn ? ` on ${t.waitingOn}` : ''}
                      {t.followUp ? `, checking back ${prettyDay(t.followUp)}` : ''}
                    </span>
                  </span>
                  <div className="row gap">
                    <button className="btn btn-sm" onClick={() => planForToday(t.id)}>
                      Ready now
                    </button>
                    <button className="btn btn-sm btn-ghost" onClick={() => updateTask(t.id, { followUp: addDayKeys(today, 7) })}>
                      Check next week
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </li>

        <li>
          <h2>{nextWeek ? 'Next week is about…' : 'This week is about…'}</h2>
          <p className="muted small">One or two things, not a plan. It’ll be waiting on Today.</p>
          <textarea
            rows={3}
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            aria-label={nextWeek ? 'What next week is about' : 'What this week is about'}
            placeholder="e.g. “Get the slides done, and two early nights.”"
          />
        </li>
      </ol>

      <button
        className="btn btn-primary btn-lg btn-block"
        onClick={() => {
          saveReview(week, intent.trim())
          celebrate(true)
          setDone(true)
        }}
      >
        <Compass size={18} /> Finish the review
      </button>
    </div>
  )
}
