import { useRef } from 'react'
import { Download, Upload } from 'lucide-react'
import { exportState, useStore } from '../store'
import { Connections } from './Connections'
import { AccountSection, PeopleSection } from './Account'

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
          <h1>Settings</h1>
        </div>
      </header>

      <section className="card settings">
        <label className="field">
          <span>What should we call you?</span>
          <input value={settings.name} onChange={(e) => update({ name: e.target.value })} />
        </label>

        <div className="field">
          <span>Theme</span>
          <div className="seg">
            {(['auto', 'light', 'dark'] as const).map((t) => (
              <button key={t} className={`seg-btn ${settings.theme === t ? 'on' : ''}`} onClick={() => update({ theme: t })}>
                {t[0].toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <label className="toggle">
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
        </div>
      </section>

      {account && <AccountSection />}
      {account?.role === 'admin' && <PeopleSection />}
      <Connections />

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
              try {
                const ok = confirm('Replace everything here with this backup?') && importAll(JSON.parse(await f.text()))
                if (ok) alert('Restored ✓')
              } catch {
                alert('That file doesn’t look like an ADHDial backup.')
              }
              e.target.value = ''
            }}
          />
        </div>
        <button
          className="btn btn-danger-ghost"
          onClick={() => {
            if (confirm('Erase all your tasks, projects and notes and start fresh? Your account stays. This can’t be undone (export first!).')) {
              // Server mode: wipe the server copy too, by importing an empty, not-yet-onboarded dataset.
              importAll({ tasks: [], projects: [], notes: [], onboarded: false })
              localStorage.removeItem('adhdial-focus')
              setTimeout(() => location.reload(), 1500)
            }
          }}
        >
          Start fresh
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
