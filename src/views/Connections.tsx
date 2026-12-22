import { useEffect, useState } from 'react'
import { CalendarDays, Plug, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useStore } from '../store'
import { api, serverInfo } from '../lib/sync'
import { SyncBadge } from '../components/Sidebar'
import { CopyButton } from './Account'

interface AppStatus {
  slug: string
  name: string
  pulls: string[]
  blurb: string
  connected: boolean
}
interface Integrations {
  composio: { configured: boolean; calendarConnected: boolean; apps?: AppStatus[]; error?: string }
}
interface Token {
  id: string
  name: string
  prefix: string
  createdAt: number
  lastUsedAt: number | null
}

const when = (t: number | null) => (t ? new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'never')

function Secret({ value }: { value: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="copy-row">
      <code tabIndex={0}>{show ? value : value.replace(/(adh_.{4}).+/, '$1••••••••••••')}</code>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShow(!show)}>
        {show ? 'Hide' : 'Show'}
      </button>
      <CopyButton value={value} />
    </div>
  )
}

export function Connections() {
  const status = useStore((s) => s.syncStatus)
  const info = serverInfo()
  const [integ, setInteg] = useState<Integrations | null>(null)
  const [tokens, setTokens] = useState<Token[]>([])
  const [fresh, setFresh] = useState<string | null>(null)
  const [tokenName, setTokenName] = useState('Grok')
  const [composioMcp, setComposioMcp] = useState<{ url: string; headers: Record<string, string> } | null>(null)
  const [err, setErr] = useState('')

  const online = !!info && status !== 'local' && status !== 'signedout'
  const loadInteg = () =>
    api<Integrations>('/api/integrations')
      .then(setInteg)
      .catch(() => {})
  const loadTokens = () =>
    api<{ tokens: Token[] }>('/api/tokens')
      .then((r) => setTokens(r.tokens))
      .catch(() => {})
  useEffect(() => {
    if (!online) return
    void loadInteg()
    void loadTokens()
    // Signing in to an app happens in another tab; coming back here should just show it connected.
    const onFocus = () => void loadInteg()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [online])

  const apps = integ?.composio.apps ?? []
  const blockCalendar = useStore((s) => s.settings.blockCalendar)
  const updateSettings = useStore((s) => s.updateSettings)
  const bothCalendars = ['googlecalendar', 'outlook'].every((slug) => apps.some((a) => a.slug === slug && a.connected))
  const [busy, setBusy] = useState('')
  const toggleApp = async (a: AppStatus) => {
    if (a.connected && !confirm(`Disconnect ${a.name}? Anything you already kept in ADHDial stays.`)) return
    setErr('')
    setBusy(a.slug)
    try {
      if (a.connected) await api(`/api/integrations/${a.slug}/disconnect`, { method: 'POST' })
      else {
        const r = await api<{ url: string }>(`/api/integrations/${a.slug}/connect`, { method: 'POST' })
        window.open(r.url, '_blank', 'noopener')
      }
      await loadInteg()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  const appList = (list: AppStatus[]) => (
    <ul className="people">
      {list.map((a) => (
        <li key={a.slug}>
          <div>
            <span className={`status-dot ${a.connected ? 'on' : ''}`} />
            <b>{a.name}</b>
            <span className="sr-only">{a.connected ? ' (connected)' : ' (not connected)'}</span>
            <div className="muted small">{a.blurb}</div>
          </div>
          <button className={`btn btn-sm ${a.connected ? 'btn-ghost' : ''}`} disabled={busy === a.slug} onClick={() => toggleApp(a)}>
            {a.connected ? 'Disconnect' : 'Connect'}
          </button>
        </li>
      ))}
    </ul>
  )

  if (!online)
    return (
      <section className="card settings">
        <h3>
          <Plug size={16} /> Connections
        </h3>
        <SyncBadge />
        <p className="muted small">
          This copy of ADHDial is running without its server, so everything stays in this browser. Run the ADHDial server (see the README) for accounts, a real database,
          syncing across devices, Grok over MCP, and your calendar, mail and task apps.
        </p>
      </section>
    )

  const mcpUrl = `${location.origin}/mcp`

  return (
    <section className="card settings">
      <h3>
        <Plug size={16} /> Connections
      </h3>
      <SyncBadge />

      <div className="field">
        <span>🤖 Grok / AI assistant (MCP)</span>
        <p className="muted small">
          Add ADHDial as a remote MCP server in Grok (or Claude, ChatGPT, Cursor…). It can then see your day, catch things in your brain dump, break tasks down and plan
          with you. It only ever sees <b>your</b> account.
        </p>
        <ol className="steps-list">
          <li>Create a key below and copy it (it’s only shown once).</li>
          <li>
            In Grok, add a remote MCP server with URL <code>{mcpUrl}</code>
          </li>
          <li>
            Set its authorization to <code>Bearer &lt;your key&gt;</code>
          </li>
        </ol>
        <div className="copy-row">
          <code tabIndex={0}>{mcpUrl}</code>
          <CopyButton value={mcpUrl} />
        </div>

        {fresh && (
          <div className="fresh-token">
            <b>New key — copy it now, you won’t see it again:</b>
            <Secret value={fresh} />
            <details>
              <summary className="small muted">Client can only take a URL?</summary>
              <p className="muted small">Use this instead (less private, since URLs can end up in logs):</p>
              <Secret value={`${mcpUrl}?key=${fresh}`} />
            </details>
          </div>
        )}

        <form
          className="row gap wrap"
          onSubmit={async (e) => {
            e.preventDefault()
            setErr('')
            try {
              const r = await api<{ token: string }>('/api/tokens', { method: 'POST', body: JSON.stringify({ name: tokenName }) })
              setFresh(r.token)
              await loadTokens()
            } catch (er) {
              setErr((er as Error).message)
            }
          }}
        >
          <input value={tokenName} onChange={(e) => setTokenName(e.target.value)} placeholder="Name, e.g. Grok" style={{ width: 'auto', flex: 1, minWidth: 140 }} aria-label="Key name" />
          <button className="btn btn-primary">
            <Plus size={15} /> Create key
          </button>
        </form>

        {tokens.length > 0 && (
          <ul className="people">
            {tokens.map((t) => (
              <li key={t.id}>
                <div>
                  <b>{t.name}</b> <code className="small">{t.prefix}…</code>
                  <div className="muted small">
                    created {when(t.createdAt)} · last used {when(t.lastUsedAt)}
                  </div>
                </div>
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={async () => {
                    if (!confirm(`Revoke “${t.name}”? Anything using it stops working immediately.`)) return
                    setErr('')
                    try {
                      await api(`/api/tokens/${t.id}`, { method: 'DELETE' })
                      await loadTokens()
                    } catch (e) {
                      setErr(`Couldn’t revoke “${t.name}”: ${(e as Error).message}`)
                    }
                  }}
                >
                  <Trash2 size={14} /> Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="field">
        <span>
          <CalendarDays size={15} style={{ verticalAlign: '-2px' }} /> Calendar & other apps (Composio)
        </span>
        {!info.composio ? (
          <p className="muted small">
            Not set up on this server. The admin can add <code>COMPOSIO_API_KEY</code> (a project key starting with <code>ak_</code>, from the Composio developer platform) to the
            server’s environment to unlock calendars, mail and task apps.
          </p>
        ) : (
          <>
            {integ?.composio.error && <p className="form-error">{integ.composio.error}</p>}
            <p className="muted small">
              Connect what you already use. Each app asks you to sign in once, in a new tab. Your events show on Today, and mail you starred or flagged plus open tasks are
              offered in Brain Dump for you to keep or skip. The only thing ADHDial ever writes is a time block, when you press Block time on a task.
            </p>
            {appList(apps.filter((a) => a.pulls.length > 0))}
            {bothCalendars && (
              <label className="field">
                <span>Time blocks go to</span>
                <select value={blockCalendar === 'auto' ? 'googlecalendar' : blockCalendar} onChange={(e) => updateSettings({ blockCalendar: e.target.value as 'googlecalendar' | 'outlook' })} style={{ width: 'auto' }}>
                  <option value="googlecalendar">Google Calendar</option>
                  <option value="outlook">Outlook</option>
                </select>
              </label>
            )}
            {apps.some((a) => a.pulls.length === 0) && (
              <>
                <p className="app-group">For your assistant only. ADHDial doesn’t read these; Grok can, through the Composio MCP below.</p>
                {appList(apps.filter((a) => a.pulls.length === 0))}
              </>
            )}
            <div className="row gap wrap">
              <button className="btn" onClick={loadInteg}>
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
                <p className="muted small">Add this as a second MCP server in Grok for Gmail, Slack, Notion and more (it asks you to sign in to each app the first time).</p>
                <div className="copy-row">
                  <code tabIndex={0}>{composioMcp.url}</code>
                  <CopyButton value={composioMcp.url} />
                </div>
                {Object.entries(composioMcp.headers).map(([k, v]) => (
                  <div key={k} className="copy-row">
                    <code tabIndex={0}>{k}: ••••••••</code>
                    <CopyButton value={v} label={`Copy ${k}`} />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      {err && <p className="form-error">{err}</p>}
    </section>
  )
}
