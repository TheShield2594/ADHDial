import { useEffect, useState } from 'react'
import { NotebookPen, Settings as Cog, Sparkles, Sunset } from 'lucide-react'
import { useStore } from './store'
import { useRoute } from './lib/nav'
import { Sidebar, TabBar, FocusPill } from './components/Sidebar'
import { CommandPalette } from './components/CommandPalette'
import { TaskDrawer } from './components/TaskDrawer'
import { Logo } from './components/bits'
import { Today } from './views/Today'
import { Inbox } from './views/Inbox'
import { Focus, useFocusEngine } from './views/Focus'
import { Projects } from './views/Projects'
import { Notes } from './views/Notes'
import { Wins } from './views/Wins'
import { WindDown } from './views/WindDown'
import { Settings } from './views/Settings'
import { unlock } from './lib/sync'

function Welcome() {
  const finish = useStore((s) => s.finishOnboarding)
  const [name, setName] = useState('')
  return (
    <div className="welcome">
      <div className="welcome-card">
        <Logo size={64} />
        <h1>
          Welcome to ADHD<span>ial</span>
        </h1>
        <p className="lede">A calm place to catch every thought, pick the one thing that matters, and actually start it.</p>
        <ul className="welcome-points">
          <li>
            <b>Dump it.</b> ⌘K from anywhere. Sort later — or never.
          </li>
          <li>
            <b>Dial in.</b> Pick a Big 3 for today, matched to your energy.
          </li>
          <li>
            <b>Start small.</b> Tiny steps and a visual timer get you moving.
          </li>
          <li>
            <b>No shame.</b> No red overdue badges, no streaks to break.
          </li>
        </ul>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            finish(name.trim())
          }}
        >
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your first name (optional)" />
          <button className="btn btn-primary btn-lg btn-block" type="submit">
            Let’s go
          </button>
        </form>
        <p className="muted small">Everything stays private on this device.</p>
      </div>
    </div>
  )
}

function Unlock() {
  const [token, setToken] = useState('')
  const [err, setErr] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <div className="welcome">
      <div className="welcome-card">
        <Logo size={64} />
        <h1>
          Welcome back to ADHD<span>ial</span>
        </h1>
        <p className="lede">This ADHDial is protected. Enter the access key once on this device.</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setErr(!(await unlock(token.trim())))
            setBusy(false)
          }}
        >
          <input autoFocus type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Access key" autoComplete="current-password" />
          <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={!token.trim() || busy}>
            Unlock
          </button>
          {err && <p className="coral small">That key didn’t work. It’s the ADHDIAL_TOKEN set on the server.</p>}
        </form>
      </div>
    </div>
  )
}

function useTheme() {
  const { theme, calm } = useStore((s) => s.settings)
  useEffect(() => {
    const root = document.documentElement
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
      root.dataset.theme = dark ? 'dark' : 'light'
      root.dataset.calm = calm ? 'true' : 'false'
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#15131F' : '#FBF8F3')
    }
    apply()
    const mq = matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme, calm])
}

export default function App() {
  const route = useRoute()
  const onboarded = useStore((s) => s.onboarded)
  const syncStatus = useStore((s) => s.syncStatus)
  useTheme()
  useFocusEngine()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route.view, route.id])

  if (syncStatus === 'locked') return <Unlock />
  if (syncStatus === 'connecting') return <div className="welcome" aria-busy="true" />
  if (!onboarded) return <Welcome />

  let page: React.ReactNode
  switch (route.view) {
    case 'inbox':
      page = <Inbox />
      break
    case 'focus':
      page = <Focus />
      break
    case 'projects':
      page = <Projects id={route.id} />
      break
    case 'notes':
      page = <Notes id={route.id} />
      break
    case 'wins':
      page = <Wins />
      break
    case 'winddown':
      page = <WindDown />
      break
    case 'settings':
      page = <Settings />
      break
    default:
      page = <Today />
  }

  return (
    <div className="shell">
      <Sidebar current={route.view} />
      <header className="mobile-top">
        <a href="#/today" className="brand">
          <Logo size={26} />
          <span className="brand-name">
            ADHD<span>ial</span>
          </span>
        </a>
        <div className="row">
          {route.view !== 'focus' && <FocusPill />}
          <a href="#/notes" className="icon-btn" aria-label="Notes">
            <NotebookPen size={20} />
          </a>
          <a href="#/wins" className="icon-btn" aria-label="Wins">
            <Sparkles size={20} />
          </a>
          <a href="#/winddown" className="icon-btn" aria-label="Wind down">
            <Sunset size={20} />
          </a>
          <a href="#/settings" className="icon-btn" aria-label="Settings">
            <Cog size={20} />
          </a>
        </div>
      </header>
      <main className="main" key={route.view + (route.id ?? '')}>
        {page}
      </main>
      <TabBar current={route.view} />
      <TaskDrawer />
      <CommandPalette />
    </div>
  )
}
