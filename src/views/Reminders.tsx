import { useEffect, useState } from 'react'
import { Bell, BellOff, Send } from 'lucide-react'
import { useStore } from '../store'
import { disablePush, enablePush, pushEnabled, pushSupport, testPush } from '../lib/push'

const HOURS = Array.from({ length: 24 }, (_, h) => h)
const hourLabel = (h: number) => (h === 0 ? 'Midnight' : h === 12 ? 'Noon' : new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' }))

function HourSelect({ value, onChange, off = 'Off', label }: { value: number | null; onChange: (h: number | null) => void; off?: string | null; label: string }) {
  return (
    <select aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} style={{ width: 'auto' }}>
      {off !== null && <option value="">{off}</option>}
      {HOURS.map((h) => (
        <option key={h} value={h}>
          {hourLabel(h)}
        </option>
      ))}
    </select>
  )
}

/**
 * Reminders that arrive when they matter, even with the app closed ("point of performance").
 * Every one is opt-in, quiet, and worded as an offer. The choices sync; turning them on is per device.
 */
export function RemindersSection() {
  const settings = useStore((s) => s.settings)
  const update = useStore((s) => s.updateSettings)
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const support = pushSupport()

  useEffect(() => {
    let live = true
    pushEnabled()
      .then((v) => live && setOn(v))
      .catch(() => live && setOn(false))
    return () => {
      live = false
    }
  }, [])

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setMsg('')
    try {
      await fn()
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card settings" aria-labelledby="reminders-title">
      <h3 id="reminders-title">
        <Bell size={16} /> Reminders
      </h3>
      <p className="muted small">Gentle cues at the moment they help, even when ADHDial is closed. Only the ones you pick, and never during quiet hours.</p>

      <div className="row gap wrap">
        {support === 'ios-install' ? (
          <p className="small">On iPhone and iPad, add ADHDial to your Home Screen first (Share → Add to Home Screen), then turn reminders on from there.</p>
        ) : support === 'unsupported' ? (
          <p className="small muted">This browser can’t receive reminders. Try Chrome, Edge, Firefox or Safari, or the installed app.</p>
        ) : support === 'denied' ? (
          <p className="small">Notifications are blocked for ADHDial in this browser. Allow them in the site settings, then come back here.</p>
        ) : on ? (
          <>
            <span className="chip">On for this device</span>
            <button
              className="btn btn-sm"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const r = await testPush()
                  setMsg(r.sent ? 'Sent. It should show up in a moment.' : 'Nothing was delivered. Try turning reminders off and on again.')
                })
              }
            >
              <Send size={14} /> Send a test
            </button>
            <button
              className="btn btn-sm btn-ghost"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await disablePush()
                  setOn(false)
                })
              }
            >
              <BellOff size={14} /> Turn off here
            </button>
          </>
        ) : (
          <button
            className="btn btn-primary"
            disabled={busy || on === null}
            onClick={() =>
              run(async () => {
                await enablePush()
                setOn(true)
              })
            }
          >
            <Bell size={16} /> Turn on for this device
          </button>
        )}
        {msg && (
          <span className="small muted" role="status">
            {msg}
          </span>
        )}
      </div>

      <label className="toggle">
        <input type="checkbox" checked={settings.remindFocus} onChange={(e) => update({ remindFocus: e.target.checked })} />
        <span>
          <b>When a focus block or break ends</b>
          <small>On time, even if the tab is asleep or you started the timer on another device.</small>
        </span>
      </label>

      <div className="grid2">
        <label className="field">
          <span>What’s due today</span>
          <HourSelect label="What’s due today" value={settings.remindDueAt} onChange={(h) => update({ remindDueAt: h })} />
          <small className="muted">A morning heads-up, only on days something is due.</small>
        </label>
        <label className="field">
          <span>Pick today’s three</span>
          <HourSelect label="Pick today’s three" value={settings.remindBigAt} onChange={(h) => update({ remindBigAt: h })} />
          <small className="muted">“Ready to pick today’s three?” Skipped once you have.</small>
        </label>
        <label className="field">
          <span>Wind down</span>
          <HourSelect label="Wind down" value={settings.remindWindDownAt} onChange={(h) => update({ remindWindDownAt: h })} />
          <small className="muted">A nudge to close the day. Skipped once you have.</small>
        </label>
        <div className="field">
          <span>Quiet hours</span>
          <div className="row gap wrap small">
            <HourSelect label="Quiet from" value={settings.quietFrom} off="None" onChange={(h) => update({ quietFrom: h })} />
            {settings.quietFrom != null && (
              <>
                until
                <HourSelect label="Quiet until" value={settings.quietTo} off={null} onChange={(h) => update({ quietTo: h ?? 7 })} />
              </>
            )}
          </div>
          <small className="muted">No scheduled reminders in this window. A timer you started still says when it’s done.</small>
        </div>
      </div>
    </section>
  )
}
