import { useState } from 'react'
import { ArrowRight, Moon, Trash2 } from 'lucide-react'
import { useStore } from '../store'
import { go } from '../lib/nav'
import { celebrate } from '../lib/sound'
import { dayKey, parseLines } from '../lib/util'
import { PageHelp } from '../components/Tour'
import { letGoTask } from '../lib/undo'

/**
 * End-of-day shutdown ritual. Closing open loops lowers the "did I forget something?"
 * background hum and makes tomorrow's start much easier.
 */
export function WindDown() {
  const tasks = useStore((s) => s.tasks)
  const saved = useStore((s) => s.shutdowns[dayKey()])
  const { rollOver, unplan, addTask, saveShutdown, updateTask } = useStore()
  const [dump, setDump] = useState('')
  const [note, setNote] = useState(saved ?? '')
  const [done, setDone] = useState(false)
  const today = dayKey()

  const doneToday = tasks.filter((t) => t.doneAt && dayKey(new Date(t.doneAt)) === today)
  const open = tasks.filter((t) => t.plannedFor && t.plannedFor <= today && t.status !== 'done')
  const doing = tasks.filter((t) => t.status === 'doing')

  if (done)
    return (
      <div className="page center-page">
        <div className="shutdown-done">
          <Moon size={48} className="accent" />
          <h1>Shutdown complete.</h1>
          <p>Everything is captured. Nothing is lost. You’re allowed to stop thinking about work now.</p>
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
          <p className="eyebrow">Close the loops</p>
          <div className="title-row">
            <h1>Wind Down</h1>
            <PageHelp view="winddown" name="Wind Down" />
          </div>
        </div>
      </header>

      <ol className="ritual">
        <li>
          <h2>Look what you did</h2>
          {doneToday.length ? (
            <ul className="win-list">
              {doneToday.map((t) => (
                <li key={t.id}>✓ {t.title}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nothing checked off? Days like that count too — rest is productive. What did you handle that wasn’t on a list?</p>
          )}
        </li>

        <li>
          <h2>Decide on what’s left</h2>
          {open.length === 0 ? (
            <p className="muted">Nothing left hanging. 🙌</p>
          ) : (
            <div className="list">
              {open.map((t) => (
                <div key={t.id} className="carry">
                  <span>{t.title}</span>
                  <div className="row gap">
                    <button className="btn btn-sm" onClick={() => rollOver(t.id)} title="Move to tomorrow">
                      Tomorrow <ArrowRight size={14} />
                    </button>
                    <button className="btn btn-sm btn-ghost" onClick={() => {
                        unplan(t.id)
                        updateTask(t.id, { status: 'someday' })
                      }}
                      title="Park it in Someday, no date"
                    >
                      Someday
                    </button>
                    <button className="icon-btn subtle" aria-label="Let it go" title="Let it go" onClick={() => letGoTask(t.id)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {doing.length > 0 && (
            <>
              <p className="muted small">Half-finished things — leave a breadcrumb so tomorrow-you can jump right back in:</p>
              {doing.map((t) => (
                <label key={t.id} className="field">
                  <span className="small">{t.title}</span>
                  <input value={t.leftOff} placeholder="📍 where I left off…" onChange={(e) => updateTask(t.id, { leftOff: e.target.value })} />
                </label>
              ))}
            </>
          )}
        </li>

        <li>
          <h2>Empty your head</h2>
          <p className="muted small">Anything still buzzing? One per line → Brain Dump. Deal with it tomorrow.</p>
          <textarea rows={3} value={dump} onChange={(e) => setDump(e.target.value)} placeholder="…" aria-label="Anything still on your mind, one per line" />
        </li>

        <li>
          <h2>A note to tomorrow-you</h2>
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} aria-label="A note to tomorrow-you" placeholder="e.g. “Start with the email to Sam — it’s quick and unblocks everything.”" />
        </li>
      </ol>

      <button
        className="btn btn-primary btn-lg btn-block"
        onClick={() => {
          // new tasks go on top, so add in reverse to keep the order she typed
          parseLines(dump).reverse().forEach((title) => addTask({ title, status: 'inbox' }))
          saveShutdown(note.trim())
          celebrate(true)
          setDone(true)
        }}
      >
        <Moon size={18} /> Shut down for the day
      </button>
      <p className="muted small center">
        End of the week? The <a href="#/review">weekly review</a> zooms out a little further.
      </p>
    </div>
  )
}
