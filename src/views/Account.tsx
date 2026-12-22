import { useEffect, useState } from 'react'
import { Check, Copy, KeyRound, LogOut, Shield, Trash2, UserPlus, Users } from 'lucide-react'
import { useStore, type Account } from '../store'
import { api, signOut } from '../lib/sync'

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={async () => {
        await navigator.clipboard.writeText(value)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : label}
    </button>
  )
}

export function AccountSection() {
  const account = useStore((s) => s.account)!
  const [name, setName] = useState(account.name)
  const [email, setEmail] = useState(account.email)
  const [msg, setMsg] = useState('')
  const [pw, setPw] = useState({ current: '', next: '' })
  const [pwMsg, setPwMsg] = useState('')

  const saveProfile = async () => {
    try {
      const r = await api<{ user: Account }>('/api/account', { method: 'PATCH', body: JSON.stringify({ name, email }) })
      useStore.setState({ account: r.user })
      setMsg('Saved ✓')
    } catch (e) {
      setMsg((e as Error).message)
    }
    setTimeout(() => setMsg(''), 2500)
  }

  return (
    <section className="card settings">
      <h3>
        <Shield size={16} /> Account
      </h3>
      <div className="grid2">
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className="field">
          <span>Email (used to sign in)</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
      </div>
      <div className="row gap">
        <button className="btn" disabled={name === account.name && email === account.email} onClick={saveProfile}>
          Save
        </button>
        {msg && <span className="small muted">{msg}</span>}
      </div>

      <form
        className="field"
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            await api('/api/account/password', { method: 'POST', body: JSON.stringify(pw) })
            setPw({ current: '', next: '' })
            setPwMsg('Password changed ✓ (other devices were signed out)')
          } catch (err) {
            setPwMsg((err as Error).message)
          }
        }}
      >
        <span>Change password</span>
        <div className="grid2">
          <label className="field">
            <span>Current password</span>
            <input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" />
          </label>
          <label className="field">
            <span>New password (8+ characters)</span>
            <input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" minLength={8} />
          </label>
        </div>
        <div className="row gap">
          <button className="btn" disabled={!pw.current || pw.next.length < 8}>
            <KeyRound size={15} /> Update password
          </button>
          {pwMsg && <span className="small muted">{pwMsg}</span>}
        </div>
      </form>

      <div className="row gap wrap">
        <button
          className="btn"
          onClick={async () => {
            try {
              await signOut()
            } catch {
              alert('Couldn’t reach the server to sign out. You’re still signed in — check your connection and try again.')
            }
          }}
        >
          <LogOut size={15} /> Sign out
        </button>
        <button
          className="btn btn-ghost"
          onClick={async () => {
            await api('/api/account/logout-everywhere', { method: 'POST' })
            alert('Signed out of every other device.')
          }}
        >
          Sign out other devices
        </button>
      </div>
    </section>
  )
}

interface Invite {
  id: string
  role: string
  email: string | null
  expiresAt: number
}

/** Admin-only: invite people, reset passwords, manage roles. */
export function PeopleSection() {
  const me = useStore((s) => s.account)!
  const [users, setUsers] = useState<Account[]>([])
  const [invites, setInvites] = useState<Invite[]>([])
  const [link, setLink] = useState<{ url: string; label: string } | null>(null)
  const [role, setRole] = useState<'member' | 'admin'>('member')
  const [err, setErr] = useState('')

  const load = () =>
    api<{ users: Account[]; invites: Invite[] }>('/api/admin/users')
      .then((r) => {
        setUsers(r.users)
        setInvites(r.invites)
      })
      .catch((e) => setErr(e.message))
  useEffect(() => void load(), [])

  const act = async (fn: () => Promise<unknown>) => {
    setErr('')
    try {
      await fn()
      await load()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <section className="card settings">
      <h3>
        <Users size={16} /> People
      </h3>
      <p className="muted small">Everyone gets their own private tasks, notes and calendar. As an admin you manage accounts, but you can’t see anyone else’s data.</p>
      <ul className="people">
        {users.map((u) => (
          <li key={u.id}>
            <div>
              <b>{u.name || u.email}</b> {u.id === me.id && <span className="chip">you</span>} {u.role === 'admin' && <span className="chip">admin</span>}
              <div className="muted small">{u.email}</div>
            </div>
            {u.id !== me.id && (
              <div className="row gap wrap">
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    act(async () => {
                      const r = await api<{ url: string }>(`/api/admin/users/${u.id}/reset-link`, { method: 'POST' })
                      setLink({ url: r.url, label: `Password reset link for ${u.name || u.email} (valid 24 hours, works once)` })
                    })
                  }
                >
                  Reset link
                </button>
                <button
                  className="btn btn-sm btn-ghost"
                  onClick={() => act(() => api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ role: u.role === 'admin' ? 'member' : 'admin' }) }))}
                >
                  Make {u.role === 'admin' ? 'member' : 'admin'}
                </button>
                <button
                  className="icon-btn subtle"
                  aria-label={`Remove ${u.email}`}
                  onClick={() => confirm(`Remove ${u.email} and ALL their data? This can’t be undone.`) && act(() => api(`/api/admin/users/${u.id}`, { method: 'DELETE' }))}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      <div className="row gap wrap">
        <select value={role} onChange={(e) => setRole(e.target.value as 'member' | 'admin')} style={{ width: 'auto' }} aria-label="Role for new person">
          <option value="member">as member</option>
          <option value="admin">as admin</option>
        </select>
        <button
          className="btn btn-primary"
          onClick={() =>
            act(async () => {
              const r = await api<{ url: string }>('/api/admin/invites', { method: 'POST', body: JSON.stringify({ role }) })
              setLink({ url: r.url, label: 'Invite link — send it to them (valid 7 days, works once)' })
            })
          }
        >
          <UserPlus size={16} /> Invite someone
        </button>
      </div>

      {link && (
        <div className="field">
          <span className="small">{link.label}</span>
          <div className="copy-row">
            <code tabIndex={0}>{link.url}</code>
            <CopyButton value={link.url} />
          </div>
        </div>
      )}

      {invites.length > 0 && (
        <div className="field">
          <span className="small muted">Open invites</span>
          {invites.map((i) => (
            <div key={i.id} className="row between small">
              <span>
                {i.role} invite · expires {new Date(i.expiresAt).toLocaleDateString()}
              </span>
              <button className="linklike" onClick={() => act(() => api(`/api/admin/invites/${i.id}`, { method: 'DELETE' }))}>
                Cancel
              </button>
            </div>
          ))}
        </div>
      )}
      {err && <p className="form-error">{err}</p>}
    </section>
  )
}
