import { useRef } from 'react'
import { Compass, Download, Upload } from 'lucide-react'
import { exportState, useStore } from '../store'
import { useFocus } from '../lib/focus'
import { startTour } from '../lib/tour'
import { Connections } from './Connections'
import { AccountSection, PeopleSection } from './Account'
import { PageHelp } from '../components/Tour'
import { RecentlyLetGo } from './LetGo'
import { RemindersSection } from './Reminders'

// Each swatch shows another scheme, so its colours live in styles.css next to that scheme's tokens.
const SCHEMES = [
  { id: 'moonstone' as const, name: 'Moonstone', hint: 'Frosted periwinkle to dusk' },
  { id: 'ocean' as const, name: 'Ocean', hint: 'Soft blue, cool & calm' },
  { id: 'sand' as const, name: 'Sand', hint: 'Warm paper, slate blue' },
  { id: 'lavender' as const, name: 'Lavender', hint: 'Dusty violet, quiet' },
]

const DAY_STARTS = Array.from({ length: 13 }, (_, h) => h)
const DAY_ENDS = Array.from({ length: 13 }, (_, h) => h + 12)
const HOURS = Array.from({ length: 25 }, (_, h) => h)
const hourLabel = (h: number) =>
  h === 0 || h === 24 ? 'Midnight' : h === 12 ? 'Noon' : new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' })
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ d, name: new Date(2024, 0, 7 + d).toLocaleDateString(undefined, { weekday: 'long' }) }))

export function Settings() {
  const settings = useStore((s) => s.settings)
  const update = useStore((s) => s.updateSettings)
  const importAll = useStore((s) => s.importAll)
  const file = useRef<HTMLInputElement>(null)
  const account = useStore((s) => s.account)

  const download = () => {
    const blob = new Blob([JSON.stringify(exportState(), null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `adhdial-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="page narrow">
      <header className="page-head">
        <div>
          <p className="eyebrow">Make it yours</p>
          <div className="title-row">
            <h1>Settings</h1>
            <PageHelp view="settings" name="Settings" />
          </div>
        </div>
      </header>

      <section className="card settings" data-tour="appearance">
        <label className="field">
          <span>What should we call you?</span>
          <input value={settings.name} onChange={(e) => update({ name: e.target.value })} />
        </label>

        <div className="field">
          <span>Colour scheme</span>
          <div className="scheme-row" role="radiogroup" aria-label="Colour scheme">
            {SCHEMES.map((sc) => (
              <button
                key={sc.id}
                role="radio"
                aria-checked={settings.scheme === sc.id}
                className={`scheme ${settings.scheme === sc.id ? 'on' : ''}`}
                onClick={() => update({ scheme: sc.id })}
              >
                <span className="swatches" data-swatch={sc.id} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                {sc.name}
                <small className="muted">{sc.hint}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>Brightness</span>
          <div className="seg">
            {(['auto', 'light', 'dark'] as const).map((t) => (
              <button key={t} aria-pressed={settings.theme === t} className={`seg-btn ${settings.theme === t ? 'on' : ''}`} onClick={() => update({ theme: t })}>
                {{ auto: 'Match device', light: 'Light', dark: 'Dark (less glare)' }[t]}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>What the colours mean</span>
          <div className="legend">
            <span>
              <i style={{ background: 'var(--accent)' }} /> Blue — focus & actions
            </span>
            <span>
              <i style={{ background: 'var(--success)' }} /> Green — done, low energy
            </span>
            <span>
              <i style={{ background: 'var(--warn)' }} /> Amber — heads-up, medium energy
            </span>
            <span>
              <i style={{ background: 'var(--urgent)' }} /> Red — due / urgent only
            </span>
            <span>
              <i style={{ background: 'var(--effort)' }} /> {settings.scheme === 'lavender' ? 'Blue' : 'Lavender'} — high-energy work
            </span>
          </div>
        </div>

        <label className="toggle" data-tour="calm">
          <input type="checkbox" checked={settings.calm} onChange={(e) => update({ calm: e.target.checked })} />
          <span>
            <b>Calm mode</b>
            <small>Softer colors, no confetti, no motion. For overstimulated days.</small>
          </span>
        </label>

        <label className="toggle">
          <input type="checkbox" checked={settings.sound} onChange={(e) => update({ sound: e.target.checked })} />
          <span>
            <b>Gentle chimes</b>
            <small>Soft sounds when a timer starts, is nearly done, and ends.</small>
          </span>
        </label>

        <div className="field">
          <label htmlFor="time-anchor">Time anchor</label>
          <select
            id="time-anchor"
            value={settings.timeAnchor}
            onChange={(e) => update({ timeAnchor: Number(e.target.value) })}
            aria-describedby="anchor-hint"
            style={{ width: 'auto' }}
          >
            <option value={0}>Off</option>
            <option value={30}>Every half hour</option>
            <option value={60}>Every hour</option>
          </select>
          <small id="anchor-hint" className="muted">
            A soft chime and a quiet “It’s 3:30” so time doesn’t slip away. {settings.sound ? '' : 'Gentle chimes are off, so it’s just the message.'}
          </small>
          {settings.timeAnchor > 0 && (
            <div className="row gap wrap">
              <label className="row gap small">
                From
                <select value={settings.anchorFrom} onChange={(e) => update({ anchorFrom: Number(e.target.value) })} style={{ width: 'auto' }}>
                  {HOURS.slice(0, 24).map((h) => (
                    <option key={h} value={h}>
                      {hourLabel(h)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="row gap small">
                until
                <select value={settings.anchorTo} onChange={(e) => update({ anchorTo: Number(e.target.value) })} style={{ width: 'auto' }}>
                  {HOURS.slice(1).map((h) => (
                    <option key={h} value={h}>
                      {hourLabel(h)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>

        <label className="toggle">
          <input type="checkbox" checked={settings.focusNudge} onChange={(e) => update({ focusNudge: e.target.checked })} />
          <span>
            <b>Long-focus nudge</b>
            <small>After about 90 minutes of focus without a real break, a gentle reminder to stand up and drink some water.</small>
          </span>
        </label>

        <div className="grid2">
          <label className="field">
            <span>Default focus (min)</span>
            <input type="number" min={1} max={120} value={settings.focusMinutes} onChange={(e) => update({ focusMinutes: Math.max(1, +e.target.value || 20) })} />
          </label>
          <label className="field">
            <span>Break (min)</span>
            <input type="number" min={1} max={60} value={settings.breakMinutes} onChange={(e) => update({ breakMinutes: Math.max(1, +e.target.value || 5) })} />
          </label>
          <label className="field">
            <span>Big things per day</span>
            <input type="number" min={1} max={5} value={settings.bigLimit} onChange={(e) => update({ bigLimit: Math.min(5, Math.max(1, +e.target.value || 3)) })} />
          </label>
          <label className="field">
            <span>“Doing” limit per project</span>
            <input type="number" min={1} max={10} value={settings.wipLimit} onChange={(e) => update({ wipLimit: Math.max(1, +e.target.value || 3) })} />
          </label>
          <label className="field">
            <span>My day starts at</span>
            <select value={settings.dayStartsAt} onChange={(e) => update({ dayStartsAt: Number(e.target.value) })} aria-describedby="day-start-hint">
              {DAY_STARTS.map((h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
            <small id="day-start-hint" className="muted">Up late? Until then it still counts as the day before, so your wind-down, wins and check-in stay together.</small>
          </label>
          <label className="field">
            <span>Plan my day until</span>
            <select value={settings.dayEndsAt} onChange={(e) => update({ dayEndsAt: Number(e.target.value) })} aria-describedby="day-end-hint">
              {DAY_ENDS.map((h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
            <small id="day-end-hint" className="muted">The Today timeline fits your tasks before this, and gently says what won’t fit.</small>
          </label>
          <label className="field">
            <span>Weekly review reminder</span>
            <select
              value={settings.reviewDay ?? ''}
              onChange={(e) => update({ reviewDay: e.target.value === '' ? null : Number(e.target.value) })}
              aria-describedby="review-hint"
            >
              <option value="">No reminder</option>
              {WEEKDAYS.map(({ d, name }) => (
                <option key={d} value={d}>
                  {name}
                </option>
              ))}
            </select>
            <small id="review-hint" className="muted">A quiet offer on Today. Skip it any week; nothing is counted.</small>
          </label>
        </div>
      </section>

      {account && <RemindersSection />}
      {account && <AccountSection />}
      {account?.role === 'admin' && <PeopleSection />}
      <Connections />

      <RecentlyLetGo />

      <section className="card settings">
        <h3>Your data</h3>
        <p className="muted small">
          No ads, no tracking. Your data is stored in your own ADHDial server’s database, private to your account (or only in this browser if there’s no server). Exports are handy for extra peace of mind.
        </p>
        <div className="row gap wrap">
          <button className="btn" onClick={download}>
            <Download size={16} /> Export backup
          </button>
          <button className="btn" onClick={() => file.current?.click()}>
            <Upload size={16} /> Restore backup
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              let parsed: unknown
              try {
                parsed = JSON.parse(await f.text())
              } catch {
                parsed = null
              }
              if (!confirm('Replace everything here with this backup?')) {
                e.target.value = ''
                return
              }
              useFocus.getState().reset()
              alert(importAll(parsed) ? 'Restored ✓' : 'That file doesn’t look like an ADHDial backup. Nothing was changed.')
              e.target.value = ''
            }}
          />
        </div>
        <button
          className="btn btn-danger-ghost"
          onClick={() => {
            if (confirm('Erase all your tasks, projects and notes and start fresh? Your account stays. This can’t be undone (export first!).')) {
              // Server mode: wipe the server copy too, by importing an empty, not-yet-onboarded dataset.
              useFocus.getState().reset()
              importAll({ tasks: [], projects: [], notes: [], onboarded: false })
              setTimeout(() => location.reload(), 1500)
            }
          }}
        >
          Start fresh
        </button>
      </section>

      <section className="card">
        <h3>Need a refresher?</h3>
        <p className="muted small">A two-minute walk through each area: what it’s for and how to use it.</p>
        <button className="btn" onClick={startTour}>
          <Compass size={16} /> Show me around again
        </button>
      </section>

      <section className="card">
        <h3>Keyboard</h3>
        <ul className="kbd-list">
          <li>
            <kbd>⌘K</kbd> / <kbd>Ctrl K</kbd> Brain dump & search anywhere
          </li>
          <li>
            <kbd>⇧ Enter</kbd> in the dump box: capture and keep going
          </li>
          <li>
            <kbd>Esc</kbd> close any panel
          </li>
        </ul>
      </section>
    </div>
  )
}
