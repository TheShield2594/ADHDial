import { useEffect, useState } from 'react'
import { Logo } from '../components/bits'
import { api, serverInfo, signedIn, ApiError } from '../lib/sync'

type Mode = 'login' | 'setup' | 'invite' | 'reset' | 'signup'

function linkFromHash(): { kind: 'invite' | 'reset'; code: string } | null {
  const m = location.hash.match(/^#\/(invite|reset)\/([\w-]+)/)
  return m ? { kind: m[1] as 'invite' | 'reset', code: m[2] } : null
}

const COPY: Record<Mode, { title: string; lede: string; cta: string }> = {
  setup: { title: 'Set up ADHDial', lede: 'Create the first account. It’ll be the admin, who can invite others.', cta: 'Create my account' },
  login: { title: 'Welcome back', lede: 'Sign in to pick up where you left off.', cta: 'Sign in' },
  invite: { title: 'You’re invited', lede: 'Create your account. Everything you add is private to you.', cta: 'Create my account' },
  signup: { title: 'Create an account', lede: 'Everything you add is private to you.', cta: 'Create my account' },
  reset: { title: 'Choose a new password', lede: 'You’ll be signed in right after, and signed out everywhere else.', cta: 'Save & sign in' },
}

export function Auth() {
  const info = serverInfo()
  const link = linkFromHash()
  const initial: Mode = info?.needsSetup ? 'setup' : link ? link.kind : 'login'
  const [mode, setMode] = useState<Mode>(initial)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [linkOk, setLinkOk] = useState<boolean | null>(link && initial !== 'setup' ? null : true)
  /** Signed in fine, but loading data failed — retry the load, not the sign-in. */
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    if (!link || initial === 'setup') return
    api<{ email: string | null }>(`/api/auth/link/${link.kind}/${link.code}`)
      .then((r) => {
        setLinkOk(true)
        if (r.email) setEmail(r.email)
      })
      .catch((e: ApiError) => {
        setLinkOk(false)
        setError(e.message)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const c = COPY[mode]
  const needsName = mode === 'setup' || mode === 'invite' || mode === 'signup'
  const needsEmail = mode !== 'reset'

  const loadData = async () => {
    try {
      await signedIn()
      setLoadFailed(false)
    } catch {
      setLoadFailed(true)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const body =
        mode === 'login'
          ? { email, password }
          : mode === 'setup'
            ? { name, email, password, code: code.trim() }
            : mode === 'reset'
              ? { code: link?.code, password }
              : { name, email, password, invite: link?.code }
      const path = { login: 'login', setup: 'setup', invite: 'register', signup: 'register', reset: 'reset' }[mode]
      await api(`/api/auth/${path}`, { method: 'POST', body: JSON.stringify(body) })
      if (link) history.replaceState(null, '', '#/today')
      await loadData()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="welcome">
      <div className="welcome-card auth-card">
        <div className="row gap">
          <Logo size={44} />
          <span className="brand-name">
            ADHD<span>ial</span>
          </span>
        </div>
        <div>
          <h1>{c.title}</h1>
          <p className="lede">{c.lede}</p>
        </div>

        {loadFailed ? (
          <>
            <p className="form-error" role="alert">
              You’re signed in, but your data didn’t load (connection hiccup?).
            </p>
            <button
              className="btn btn-primary btn-lg btn-block"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                await loadData()
                setBusy(false)
              }}
            >
              Try again
            </button>
          </>
        ) : linkOk === false ? (
          <>
            <p className="form-error">{error}</p>
            <button className="btn" onClick={() => (location.hash = '#/today', setMode('login'), setLinkOk(true), setError(''))}>
              Go to sign in
            </button>
          </>
        ) : (
          <form onSubmit={submit} className="auth-form">
            {mode === 'setup' && (
              <label className="field">
                <span>Setup code</span>
                <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" required placeholder="From the server log" />
                <small className="muted">Printed in the server’s log on first start, so only you can create the admin account.</small>
              </label>
            )}
            {needsName && (
              <label className="field">
                <span>Your name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus={mode !== 'setup'} />
              </label>
            )}
            {needsEmail && (
              <label className="field">
                <span>Email</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required autoFocus={mode === 'login'} />
              </label>
            )}
            <label className="field">
              <span>{mode === 'login' ? 'Password' : 'Choose a password'}</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                minLength={mode === 'login' ? undefined : 8}
                required
                autoFocus={mode === 'reset'}
              />
              {mode !== 'login' && <small className="muted">At least 8 characters. A short sentence is easy to remember.</small>}
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="btn btn-primary btn-lg btn-block" disabled={busy || linkOk === null}>
              {busy ? 'One sec…' : c.cta}
            </button>
          </form>
        )}

        {mode === 'login' && (
          <p className="muted small">
            Forgot your password? Ask your ADHDial admin for a reset link.
            {info?.signupOpen && (
              <>
                {' '}
                New here?{' '}
                <button className="linklike" onClick={() => setMode('signup')}>
                  Create an account
                </button>
              </>
            )}
          </p>
        )}
        {mode === 'signup' && (
          <button className="linklike small" onClick={() => setMode('login')}>
            I already have an account
          </button>
        )}
      </div>
    </div>
  )
}
