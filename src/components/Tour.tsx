import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, CircleHelp, X } from 'lucide-react'
import { useStore } from '../store'
import { go, useRoute, useUI, type View } from '../lib/nav'
import { useDialog } from '../lib/dialog'
import { useTour } from '../lib/tour'
import { dayKey } from '../lib/util'

interface Step {
  /** Page the step lives on. Omitted = stay wherever we are. */
  view?: View
  /** Which page's ? button shows this step. A page's steps must sit next to each other. */
  area?: View
  /** Comma-separated CSS selectors, in order of preference; the first visible match wins. None = centred card. */
  target?: string
  title: string
  body: React.ReactNode
  /** A concrete "here's how" line, so each stop teaches one action. */
  how?: React.ReactNode
  /** Optional "try it now" button. The tour steps aside while it's open and comes back after. */
  tryIt?: { label: string; run: () => void }
}

const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const K = () => <kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>

const openFirstTodayTask = () => {
  const today = dayKey()
  const tasks = useStore.getState().tasks.filter((t) => t.plannedFor === today && t.status !== 'done')
  const t = tasks.find((x) => x.big) ?? tasks[0]
  if (t) useUI.getState().openTask(t.id)
}

const STEPS: Step[] = [
  {
    view: 'today',
    title: 'A quick look around',
    body: 'One stop per area: what it’s for and how to use it. Takes about two minutes.',
    how: 'Skip whenever you like. You can replay it any time from Settings.',
  },
  {
    view: 'today',
    target: '[data-tour="big3"]',
    area: 'today',
    title: 'Today: your Big 3',
    body: 'This is home. Pick up to three things that matter today. Everything else goes under “Also today”.',
    how: (
      <>
        Tap <b>☆</b> on a task to make it one of your Big 3.
      </>
    ),
  },
  {
    view: 'today',
    target: '[data-tour="checkin"]',
    area: 'today',
    title: 'A one-tap check-in',
    body: 'Tell ADHDial how your battery is. On a low day it offers small, easy wins instead of the heavy stuff.',
    how: 'Tap your battery level and you’re checked in. Mood and one win are optional, and you can change any of it later.',
  },
  {
    view: 'today',
    target: '[data-tour="big3"] .task-row, [data-tour="today-list"] .task-row',
    area: 'today',
    title: 'Open any task',
    body: 'Tap a task to break it into tiny steps, set its energy and time, or note where you left off.',
    how: (
      <>
        Tick the circle when it’s done. Press <b>▶</b> to start a focus timer on it.
      </>
    ),
    tryIt: { label: 'Open this one', run: openFirstTodayTask },
  },
  {
    target: '.capture-btn, .tab-capture',
    area: 'inbox',
    title: 'Brain dump, from anywhere',
    body: 'A thought pops up mid-task? Type it, press Enter, and it’s caught. No sorting, no decisions.',
    how: (
      <>
        Press <K /> on any page, or tap the ⚡ button.
      </>
    ),
    tryIt: { label: 'Try it now', run: () => useUI.getState().setPalette(true) },
  },
  {
    view: 'inbox',
    target: '[data-tour="dump"]',
    area: 'inbox',
    title: 'Brain Dump: sort later, or never',
    body: 'Everything you capture waits here. Paste a whole messy list and each line becomes its own item.',
    how: (
      <>
        When you have the energy, press <b>Sort one at a time</b>: Today, Up next, Someday, a note, or let it go.
      </>
    ),
  },
  {
    view: 'focus',
    target: '.focus-main',
    area: 'focus',
    title: 'Focus: one thing, one timer',
    body: 'Pick a task and start a short timer. The countdown makes time visible, and breaks are built in.',
    how: 'Choose a task, press Start, and give it just the first few minutes. Stopping early still counts.',
  },
  {
    view: 'tasks',
    target: '[data-tour="tasks"]',
    area: 'tasks',
    title: 'All tasks: nothing gets lost',
    body: 'Every task lives here, including the ones parked in Someday or without a project.',
    how: 'Tell it how much time and energy you have, and it shows only what fits.',
  },
  {
    view: 'projects',
    target: '.project-card, [data-tour="projects"]',
    area: 'projects',
    title: 'Projects: the bigger picture',
    body: 'Group related tasks and write down why they matter, for the days when you forget.',
    how: 'Open a project to see its tasks on a simple board you can drag cards across.',
  },
  {
    view: 'notes',
    target: '[data-tour="notes"]',
    area: 'notes',
    title: 'Notes: your second brain',
    body: 'For anything that isn’t a task: ideas, reference, how your brain works best.',
    how: (
      <>
        Add <b>#tags</b>, link notes with <b>[[double brackets]]</b>, and pin the ones you need often.
      </>
    ),
  },
  {
    view: 'wins',
    target: '.stat-row',
    area: 'wins',
    title: 'Wins: proof you’re doing it',
    body: 'Everything you’ve finished. There are no streaks to break, only evidence for the hard days.',
  },
  {
    view: 'winddown',
    target: '.ritual > li:first-child',
    area: 'winddown',
    title: 'Wind Down: close the day',
    body: 'A short evening ritual. See what you did, decide what moves to tomorrow, and empty your head.',
    how: 'Leave a note for tomorrow-you. It’ll be waiting on Today in the morning.',
  },
  {
    view: 'review',
    target: '.ritual > li:first-child',
    area: 'review',
    title: 'Weekly review: zoom out',
    body: 'About ten minutes, once a week: look at your wins, sort Someday, check each project’s next step, and choose what next week is about.',
    how: 'Pick a day for a gentle reminder in Settings. Skip a week whenever you like; nothing is counted.',
  },
  {
    view: 'settings',
    target: '[data-tour="calm"], [data-tour="appearance"]',
    area: 'settings',
    title: 'Make it calmer, or make it yours',
    body: 'Colour schemes, dark mode, focus length and the size of your Big 3 all live here.',
    how: (
      <>
        Turn on <b>Calm mode</b> for softer colour and no motion. This tour lives here too.
      </>
    ),
  },
  {
    view: 'today',
    title: 'You’re all set',
    body: 'Start small. Pick one thing from your Big 3, or press Pick for me and let ADHDial choose.',
    how: (
      <>
        Lost track of something? <K /> finds any task, note or page.
      </>
    ),
  },
]

type Rect = { top: number; left: number; width: number; height: number }

const reduceMotion = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.calm === 'true'

function findTarget(selector?: string): HTMLElement | null {
  if (!selector) return null
  for (const s of selector.split(',')) {
    const hit = [...document.querySelectorAll<HTMLElement>(s)].find((el) => el.getClientRects().length > 0)
    if (hit) return hit
  }
  return null
}

/** Shows `step` once its page is on screen: spotlight + card. Keyboard: ←/→ to move, Esc to stop. */
function TourCard({ index, from, to, onEnd }: { index: number; from: number; to: number; onEnd: () => void }) {
  const step = STEPS[index]
  const help = from > 0 || to < STEPS.length - 1
  const total = to - from + 1
  const pos = index - from + 1
  const route = useRoute()
  const goTo = useTour((s) => s.goTo)
  const ref = useDialog<HTMLDivElement>(onEnd)
  const nextBtn = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<Rect | null>(null)
  const last = index === to
  const onPage = !step.view || route.view === step.view

  // Walk to the step's page.
  useEffect(() => {
    if (step.view && route.view !== step.view) go(step.view)
  }, [step.view, route.view])

  const measure = useCallback(() => {
    const el = findTarget(step.target)
    if (!el) return setRect(null)
    const r = el.getBoundingClientRect()
    const pad = 6
    setRect({ top: r.top - pad, left: r.left - pad, width: r.width + pad * 2, height: r.height + pad * 2 })
  }, [step.target])

  // Find the target once the page has rendered, bring it into view, then keep the spotlight on it.
  useLayoutEffect(() => {
    if (!onPage) return
    setRect(null)
    let cancelled = false
    const timers: ReturnType<typeof setTimeout>[] = []
    const first = requestAnimationFrame(() => {
      if (cancelled) return
      const el = findTarget(step.target)
      // Bring it near the top (under the phone header) so the card has room below it.
      // Things in the sidebar or tab bar never scroll, so leave the page alone for those.
      if (el && !el.closest('.sidebar, .tabbar')) {
        const header = document.querySelector('.mobile-top')?.getBoundingClientRect().height ?? 0
        const top = window.scrollY + el.getBoundingClientRect().top - header - 16
        window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion() ? 'auto' : 'smooth' })
      }
      measure()
      // The page may still be settling (fonts, smooth scroll), so check again shortly after.
      for (const ms of [120, 350, 700]) timers.push(setTimeout(measure, ms))
    })
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      cancelled = true
      cancelAnimationFrame(first)
      timers.forEach(clearTimeout)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [index, onPage, step.target, measure])

  // Each step, put focus on the main button so Enter keeps moving forward.
  useEffect(() => {
    nextBtn.current?.focus({ preventScroll: true })
  }, [index])

  const next = () => (last ? onEnd() : goTo(index + 1))
  const back = () => index > from && goTo(index - 1)

  // Targets are scrolled near the top, so the card goes below them. Only things pinned low on
  // screen (the phone's ⚡ button) get the card above. Either way the target's heading stays visible.
  const placement = !rect ? 'center' : rect.top > window.innerHeight / 2 ? 'top' : 'bottom'

  return (
    <div className="tour" data-placement={placement}>
      {rect ? (
        <div className="tour-spot" style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }} aria-hidden="true" />
      ) : (
        <div className="tour-scrim" aria-hidden="true" />
      )}
      <div
        ref={ref}
        className="tour-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') next()
          else if (e.key === 'ArrowLeft') back()
        }}
      >
        <div className="tour-top">
          <span className="eyebrow">{help && total === 1 ? 'How this page works' : `${pos} of ${total}`}</span>
          <button className="icon-btn subtle" onClick={onEnd} aria-label={help ? 'Close help' : 'Close the tour'}>
            <X size={16} />
          </button>
        </div>
        {total > 1 && (
          <div className="tour-progress" aria-hidden="true">
            <span style={{ width: `${(pos / total) * 100}%` }} />
          </div>
        )}
        <div aria-live="polite">
          <h2 id="tour-title">{step.title}</h2>
          <div id="tour-body">
            <p>{step.body}</p>
            {step.how && <p className="tour-how">{step.how}</p>}
          </div>
        </div>
        <div className="tour-actions">
          {index > from ? (
            <button className="btn btn-ghost btn-sm" onClick={back}>
              <ArrowLeft size={15} /> Back
            </button>
          ) : help ? (
            <button className="btn btn-ghost btn-sm" onClick={() => useTour.getState().start()}>
              Full tour
            </button>
          ) : (
            <button className="btn btn-ghost btn-sm" onClick={onEnd}>
              Skip the tour
            </button>
          )}
          <div className="row gap">
            {step.tryIt && (
              <button className="btn btn-sm" onClick={step.tryIt.run}>
                {step.tryIt.label}
              </button>
            )}
            <button ref={nextBtn} className="btn btn-primary btn-sm" onClick={next}>
              {last ? (help ? 'Got it' : 'Start my day') : index === 0 ? 'Show me' : 'Next'} {!last && <ArrowRight size={15} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * The guided tour. Steps aside while the brain-dump box or a task is open (so "Try it" works),
 * then comes back on the same step.
 */
export function Tour() {
  const step = useTour((s) => s.step)
  const range = useTour((s) => s.range)
  const end = useTour((s) => s.end)
  const paletteOpen = useUI((s) => s.paletteOpen)
  const openTaskId = useUI((s) => s.openTaskId)
  if (step == null || paletteOpen || openTaskId) return null
  const [from, to] = range ?? [0, STEPS.length - 1]
  const index = Math.min(Math.max(step, from), to)
  const finish = () => {
    end()
    if (!range && index === STEPS.length - 1) go('today')
  }
  return <TourCard key="tour" index={index} from={from} to={to} onEnd={finish} />
}

/** The ? next to a page title: replays just that page's part of the tour. */
export function PageHelp({ view, name }: { view: View; name: string }) {
  const idx = STEPS.flatMap((s, i) => (s.area === view ? [i] : []))
  if (!idx.length) return null
  const label = `How ${name} works`
  return (
    <button className="icon-btn page-help" onClick={() => useTour.getState().startRange(idx[0], idx[idx.length - 1])} aria-label={label} title={label}>
      <CircleHelp size={20} />
    </button>
  )
}
