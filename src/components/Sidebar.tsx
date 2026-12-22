import { useEffect, useRef, useState } from 'react'
import { Cloud, CloudOff, Compass, FolderKanban, HardDrive, RefreshCw, Inbox, ListTodo, NotebookPen, Settings, Sparkles, Sun, Sunset, Timer, Zap } from 'lucide-react'
import { useStore } from '../store'
import { go, useUI, type View } from '../lib/nav'
import { fmtClock, remainingMs, useFocus } from '../lib/focus'
import { Logo } from './bits'

const ITEMS: { view: View; label: string; Icon: typeof Sun }[] = [
  { view: 'today', label: 'Today', Icon: Sun },
  { view: 'inbox', label: 'Brain Dump', Icon: Inbox },
  { view: 'focus', label: 'Focus', Icon: Timer },
  { view: 'tasks', label: 'All tasks', Icon: ListTodo },
  { view: 'projects', label: 'Projects', Icon: FolderKanban },
  { view: 'notes', label: 'Notes', Icon: NotebookPen },
  { view: 'wins', label: 'Wins', Icon: Sparkles },
  { view: 'winddown', label: 'Wind Down', Icon: Sunset },
  { view: 'review', label: 'Weekly review', Icon: Compass },
]

export function FocusPill() {
  const f = useFocus()
  const [, tick] = useState(0)
  const title = useStore((s) => s.tasks.find((t) => t.id === f.taskId)?.title)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [])
  if (f.phase === 'idle') return null
  const left = remainingMs(f)
  return (
    <button className={`focus-pill ${f.phase}`} onClick={() => go('focus')} title="Back to focus">
      <span className="pulse" aria-hidden="true" />
      <span className="fp-time">{fmtClock(left)}</span>
      <span className="fp-label">{f.phase === 'break' ? 'Break' : title ?? 'Focusing'}</span>
    </button>
  )
}

export function SyncBadge() {
  const s = useStore((st) => st.syncStatus)
  const map = {
    local: { Icon: HardDrive, label: 'On this device', cls: '' },
    connecting: { Icon: RefreshCw, label: 'Connecting…', cls: '' },
    synced: { Icon: Cloud, label: 'Synced', cls: 'ok' },
    saving: { Icon: RefreshCw, label: 'Saving…', cls: 'ok' },
    offline: { Icon: CloudOff, label: 'Offline — will sync', cls: 'warn' },
    signedout: { Icon: CloudOff, label: 'Signed out', cls: 'warn' },
  }[s]
  return (
    <a href="#/settings" className={`sync-badge ${map.cls}`} title="Sync status — see Settings › Connections">
      <map.Icon size={14} /> {map.label}
    </a>
  )
}

export function Sidebar({ current }: { current: View }) {
  const inboxCount = useStore((s) => s.tasks.filter((t) => t.status === 'inbox').length)
  const setPalette = useUI((s) => s.setPalette)
  const account = useStore((s) => s.account)
  return (
    <nav className="sidebar" aria-label="Main">
      <div className="brand" onClick={() => go('today')}>
        <Logo />
        <span className="brand-name">
          ADHD<span>ial</span>
        </span>
      </div>
      <button className="capture-btn" onClick={() => setPalette(true)}>
        <Zap size={17} />
        <span>Brain dump</span>
        <kbd>⌘K</kbd>
      </button>
      <ul>
        {ITEMS.map(({ view, label, Icon }) => (
          <li key={view}>
            <a href={`#/${view}`} className={current === view ? 'active' : ''} aria-current={current === view ? 'page' : undefined}>
              <Icon size={19} />
              <span>{label}</span>
              {view === 'inbox' && inboxCount > 0 && <span className="badge">{inboxCount}</span>}
            </a>
          </li>
        ))}
      </ul>
      <div className="sidebar-foot">
        <FocusPill />
        <SyncBadge />
        <a href="#/settings" className={current === 'settings' ? 'active' : ''} aria-current={current === 'settings' ? 'page' : undefined}>
          {account ? <span className="avatar">{(account.name || account.email)[0].toUpperCase()}</span> : <Settings size={19} />}
          <span className="acct">
            {account ? (account.name || account.email) : 'Settings'}
            {account && <small>Settings</small>}
          </span>
        </a>
      </div>
    </nav>
  )
}

/** Bottom tab bar for phones — five targets max, big hit areas. */
export function TabBar({ current }: { current: View }) {
  const setPalette = useUI((s) => s.setPalette)
  const setPicking = useUI((s) => s.setPicking)
  // Tap to brain-dump; press and hold for Pick for me, in thumb reach from any page.
  const hold = useRef<{ timer?: ReturnType<typeof setTimeout>; fired: boolean }>({ fired: false })
  const cancelHold = () => clearTimeout(hold.current.timer)
  const tabs = ITEMS.filter((i) => ['today', 'inbox', 'focus', 'projects', 'notes'].includes(i.view))
  return (
    <nav className="tabbar" aria-label="Main">
      {tabs.slice(0, 2).map(({ view, label, Icon }) => (
        <a key={view} href={`#/${view}`} className={current === view ? 'active' : ''} aria-current={current === view ? 'page' : undefined}>
          <Icon size={22} />
          <span>{label === 'Brain Dump' ? 'Dump' : label}</span>
        </a>
      ))}
      <button
        className="tab-capture"
        aria-label="Brain dump"
        title="Tap: brain dump · Hold: pick for me"
        onPointerDown={() => {
          hold.current.fired = false
          hold.current.timer = setTimeout(() => {
            hold.current.fired = true
            navigator.vibrate?.(10)
            setPicking(true)
          }, 500)
        }}
        onPointerUp={cancelHold}
        onPointerLeave={cancelHold}
        onPointerCancel={cancelHold}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (hold.current.fired) hold.current.fired = false
          else setPalette(true)
        }}
      >
        <Zap size={24} />
      </button>
      {tabs.slice(2, 4).map(({ view, label, Icon }) => (
        <a key={view} href={`#/${view}`} className={current === view ? 'active' : ''} aria-current={current === view ? 'page' : undefined}>
          <Icon size={22} />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  )
}
