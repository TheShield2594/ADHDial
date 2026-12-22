import { useEffect, useState } from 'react'
import { ListTodo, NotebookPen, Settings as Cog, Sparkles, Sunset } from 'lucide-react'
import { useStore } from './store'
import { go, useRoute, useUI, type Route, type View } from './lib/nav'
import { takeLaunch, takeShared } from './lib/capture'
import { useSyncReady } from './lib/sync'
import { toast } from './lib/toast'
import { useFocus } from './lib/focus'
import { chime } from './lib/sound'
import { Sidebar, TabBar, FocusPill } from './components/Sidebar'
import { CommandPalette } from './components/CommandPalette'
import { TaskDrawer } from './components/TaskDrawer'
import { Logo } from './components/bits'
import { Today } from './views/Today'
import { Inbox } from './views/Inbox'
import { Focus, useFocusEngine } from './views/Focus'
import { Projects } from './views/Projects'
import { Tasks } from './views/Tasks'
import { Notes } from './views/Notes'
import { Wins } from './views/Wins'
import { WindDown } from './views/WindDown'
import { Review } from './views/Review'
import { Settings } from './views/Settings'
import { Auth } from './views/Auth'
import { Tour } from './components/Tour'
import { startTour } from './lib/tour'
import { ToastHost } from './components/Toast'
import { PickerHost } from './components/Picker'
import { useChimes } from './lib/chimes'
import { useKeepFocus } from './lib/keepFocus'

function Welcome() {
  const syncStatus = useStore((s) => s.syncStatus)
  const finish = useStore((s) => s.finishOnboarding)
  const account = useStore((s) => s.account)
  const [name, setName] = useState(account?.name.split(' ')[0] ?? '')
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
            startTour()
          }}
        >
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your first name (optional)" aria-label="Your first name (optional)" />
          <button className="btn btn-primary btn-lg btn-block" type="submit">
            Show me around <span className="welcome-time">about 2 min</span>
          </button>
          <button className="btn btn-ghost btn-block" type="button" onClick={() => finish(name.trim())}>
            I’ll explore on my own
          </button>
        </form>
        <p className="muted small">{syncStatus === 'local' ? 'Everything stays private on this device.' : 'Your data is stored privately in your account on this ADHDial server.'}</p>
      </div>
    </div>
  )
}

function useTheme() {
  const { theme, calm, scheme } = useStore((s) => s.settings)
  useEffect(() => {
    const root = document.documentElement
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
      root.dataset.theme = dark ? 'dark' : 'light'
      root.dataset.calm = calm ? 'true' : 'false'
      root.dataset.scheme = scheme ?? 'moonstone'
      // The browser bar matches the page; the tokens are the only source of colour.
      const bg = getComputedStyle(root).getPropertyValue('--bg').trim()
      if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg)
    }
    apply()
    const mq = matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme, calm, scheme])
}

/**
 * Things that came in from outside (the share sheet, a home-screen shortcut) are handled once
 * the app is ready for them: signed in, data loaded, past the welcome screen.
 */
function useOutsideCapture(ready: boolean, signedIn: boolean) {
  // Shares wait until the server has said who's signed in (or there's no server), because an
  // expired session clears everything on this device, and a share must never go with it.
  useEffect(() => {
    if (!ready || !signedIn) return
    const shared = takeShared()
    for (const d of shared) useStore.getState().addTask(d)
    if (shared.length === 1) toast(`Saved to Brain Dump: “${shared[0].title.length > 40 ? `${shared[0].title.slice(0, 38)}…` : shared[0].title}”`)
    else if (shared.length > 1) toast(`${shared.length} things saved to Brain Dump`)
  }, [ready, signedIn])
  useEffect(() => {
    if (!ready) return
    const launch = takeLaunch()
    if (launch === 'dump') useUI.getState().setPalette(true)
    if (launch === 'focus') {
      go('focus')
      const f = useFocus.getState()
      if (f.phase === 'idle') {
        chime('start')
        f.start('focus', useStore.getState().settings.focusMinutes)
      }
    }
  }, [ready])
}

const TITLES: Record<View, string> = {
  today: 'Today',
  inbox: 'Brain Dump',
  focus: 'Focus',
  tasks: 'All tasks',
  projects: 'Projects',
  notes: 'Notes',
  wins: 'Wins',
  winddown: 'Wind Down',
  review: 'Weekly review',
  settings: 'Settings',
}

/** The tab says where you are: "Groceries · Notes · ADHDial". */
function usePageTitle(route: Route, override: string | null) {
  const item = useStore((s) =>
    route.view === 'projects' ? s.projects.find((p) => p.id === route.id)?.name : route.view === 'notes' ? s.notes.find((n) => n.id === route.id)?.title : undefined,
  )
  const title = [...(override ? [override] : [item, TITLES[route.view]]), 'ADHDial'].filter(Boolean).join(' · ')
  useEffect(() => {
    document.title = title
  }, [title])
}

export default function App() {
  const route = useRoute()
  const onboarded = useStore((s) => s.onboarded)
  const syncStatus = useStore((s) => s.syncStatus)
  const openTaskId = useUI((s) => s.openTaskId)
  useTheme()
  useFocusEngine()
  useChimes()
  useKeepFocus()
  const syncReady = useSyncReady((s) => s.ready)
  useOutsideCapture(syncReady && onboarded && syncStatus !== 'signedout' && syncStatus !== 'connecting', syncStatus === 'synced' || syncStatus === 'saving' || syncStatus === 'local')

  usePageTitle(route, syncStatus === 'signedout' ? 'Sign in' : syncStatus !== 'connecting' && !onboarded ? 'Welcome' : null)

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route.view, route.id])

  if (syncStatus === 'signedout') return <Auth />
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
    case 'tasks':
      page = <Tasks />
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
    case 'review':
      page = <Review />
      break
    case 'settings':
      page = <Settings />
      break
    default:
      page = <Today />
  }

  return (
    <div className="shell">
      {/* Hash links are routes here, so the skip link moves focus by hand instead of navigating. */}
      <a
        href="#main"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('main')?.focus()
        }}
      >
        Skip to content
      </a>
      <Sidebar current={route.view} />
      <header className="mobile-top">
        <a href="#/today" className="brand" aria-label="ADHDial, go to Today">
          <Logo size={26} />
          <span className="brand-name">
            ADHD<span>ial</span>
          </span>
        </a>
        <div className="row">
          {route.view !== 'focus' && <FocusPill />}
          <a href="#/tasks" className="icon-btn" aria-label="All tasks">
            <ListTodo size={20} />
          </a>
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
      <main className="main" id="main" tabIndex={-1} key={route.view + (route.id ?? '')}>
        {page}
      </main>
      <TabBar current={route.view} />
      <TaskDrawer key={openTaskId ?? 'none'} />
      <CommandPalette />
      <PickerHost />
      <Tour />
      <ToastHost />
    </div>
  )
}
