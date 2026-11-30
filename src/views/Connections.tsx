import { useEffect, useState } from 'react'
import { CalendarDays, Check, Copy, Plug, RefreshCw } from 'lucide-react'
import { useStore } from '../store'
import { api, getToken, serverInfo, setToken } from '../lib/sync'
import { SyncBadge } from '../components/Sidebar'

function CopyRow({ value, secret = false }: { value: string; secret?: boolean }) {
  const [copied, setCopied] = useState(false)
  const [show, setShow] = useState(!secret)
  return (
    <div className="copy-row">
      <code>{show ? value : value.replace(/(key=|Bearer |: )[^&]+/, '$1••••••••')}</code>
      {secret && (
        <button className="btn btn-sm btn-ghost" onClick={() => setShow(!show)}>
          {show ? 'Hide' : 'Show'}
        </button>
      )}
      <button
        className="btn btn-sm"
        onClick={async () => {
          await navigator.clipboard.writeText(value)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

interface Integrations {
  composio: { configured: boolean; calendarConnected: boolean; error?: string }
}

export function Connections() {
  const status = useStore((s) => s.syncStatus)
  const info = serverInfo()
  const [integ, setInteg] = useState<Integrations | null>(null)
  const [composioMcp, setComposioMcp] = useState<{ url: string; headers: Record<string, string> } | null>(null)
  const [err, setErr] = useState('')

  const load = () =>
    api<Integrations>('/api/integrations')
      .then(setInteg)
      .catch(() => {})
  useEffect(() => {
    if (info && status !== 'local' && status !== 'locked') void load()
  }, [info, status])

  if (status === 'local' || !info)
    return (
      <section className="card settings">
        <h3>
          <Plug size={16} /> Connections
        </h3>
        <SyncBadge />
        <p className="muted small">
          ADHDial is running without its server, so everything stays in this browser and assistants like Grok can’t reach it. Run the ADHDial server (see the README) to
          sync across devices, connect Grok over MCP, and pull in your Google Calendar via Composio.
        </p>
      </section>
    )

  const mcpUrl = `${location.origin}/mcp`
  const token = getToken()

  return (
    <section className="card settings">
      <h3>
        <Plug size={16} /> Connections
      </h3>
      <SyncBadge />

      <div className="field">
        <span>🤖 Grok / AI assistant (MCP)</span>
        <p className="muted small">Add ADHDial as a remote MCP server in Grok (or Claude, ChatGPT, Cursor…). It can then see today, capture to your brain dump, break tasks down, and plan with you.</p>
        <label className="small muted">Server URL</label>
        <CopyRow value={mcpUrl} />
        {info.authRequired && (
          <>
            <label className="small muted">Authorization header (preferred)</label>
            <CopyRow value={`Bearer ${token}`} secret />
            <label className="small muted">URL with key — only for clients that can’t send headers</label>
            <CopyRow value={`${mcpUrl}?key=${encodeURIComponent(token)}`} secret />
          </>
        )}
      </div>

      <div className="field">
        <span>
          <CalendarDays size={15} style={{ verticalAlign: '-2px' }} /> Calendar & other apps (Composio)
        </span>
        {!info.composio ? (
          <p className="muted small">
            Not set up. Add <code>COMPOSIO_API_KEY</code> to the server’s environment and restart to unlock Google Calendar (and 1000+ other apps through Composio).
          </p>
        ) : (
          <>
            <p className="small">
              <span className={`status-dot ${integ?.composio.calendarConnected ? 'on' : ''}`} />
              Google Calendar {integ?.composio.calendarConnected ? 'connected' : 'not connected yet'}
              {integ?.composio.error && <span className="coral"> — {integ.composio.error}</span>}
            </p>
            <div className="row gap wrap">
              {!integ?.composio.calendarConnected && (
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    setErr('')
                    try {
                      const r = await api<{ url: string }>('/api/integrations/calendar/connect', { method: 'POST' })
                      window.open(r.url, '_blank', 'noopener')
                    } catch (e) {
                      setErr((e as Error).message)
                    }
                  }}
                >
                  <CalendarDays size={16} /> Connect Google Calendar
                </button>
              )}
              <button className="btn" onClick={load}>
                <RefreshCw size={15} /> Check again
              </button>
              <button
                className="btn"
                onClick={async () => {
                  setErr('')
                  try {
                    setComposioMcp(await api('/api/integrations/composio-mcp'))
                  } catch (e) {
                    setErr((e as Error).message)
                  }
                }}
              >
                Composio MCP for Grok
              </button>
            </div>
            {composioMcp && (
              <div className="field">
                <p className="muted small">Add this as a second MCP server in Grok to give it Gmail, Slack, Notion, etc. (it asks you to sign in to each app the first time).</p>
                <CopyRow value={composioMcp.url} secret />
                {Object.entries(composioMcp.headers).map(([k, v]) => (
                  <CopyRow key={k} value={`${k}: ${v}`} secret />
                ))}
              </div>
            )}
            {err && <p className="coral small">{err}</p>}
          </>
        )}
      </div>

      {info.authRequired && (
        <button
          className="btn btn-danger-ghost"
          onClick={() => {
            if (confirm('Forget the access key on this device? You’ll need it to unlock again.')) {
              setToken('')
              location.reload()
            }
          }}
        >
          Lock this device
        </button>
      )}
    </section>
  )
}
