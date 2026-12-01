import { useEffect } from 'react'
import { useStore } from '../store'
import { useFocus } from './focus'
import { chime } from './sound'
import { notify } from './notify'
import { toast, useToast } from './toast'

/** About this long of unbroken focus earns a gentle "stand up and drink some water". */
export const LONG_FOCUS_MS = 90 * 60_000

/** Is `h:m` within the anchor hours? `from` after `to` means the hours run past midnight. */
export function inAnchorHours(h: number, m: number, from: number, to: number): boolean {
  const t = h * 60 + m
  const a = from * 60
  const b = to * 60
  if (a === b) return false
  return a < b ? t >= a && t <= b : t >= a || t <= b
}

/** Only one open tab plays each cue. Storage can be blocked; then each tab just plays its own. */
function claim(key: string): boolean {
  try {
    if (localStorage.getItem('adhdial-cue') === key) return false
    localStorage.setItem('adhdial-cue', key)
  } catch {
    /* fine */
  }
  return true
}

/** A quiet message, unless an Undo is showing: that's never pushed aside for a cue. */
const say = (message: string) => {
  if (!useToast.getState().current?.undo) toast(message)
}

/**
 * Gentle cues against hyperfocus, both off by default (Settings):
 * a time anchor every 30 or 60 minutes during her chosen hours ("It's 3:30"), and after about
 * 90 minutes of unbroken focus a nudge to stand up and drink some water. They follow the sound
 * setting and are quieter in Calm mode; the words never push.
 */
export function useChimes() {
  useEffect(() => {
    let lastMark = ''
    const tick = () => {
      const s = useStore.getState().settings
      const now = new Date()
      if (s.timeAnchor) {
        const h = now.getHours()
        const m = now.getMinutes()
        const mark = `${now.toDateString()} ${h}:${m}`
        if (m % s.timeAnchor === 0 && mark !== lastMark && inAnchorHours(h, m, s.anchorFrom, s.anchorTo)) {
          lastMark = mark
          if (claim(`anchor ${mark}`)) {
            chime('anchor')
            say(`It’s ${now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.`)
          }
        }
      }
      const f = useFocus.getState()
      if (s.focusNudge && f.phase === 'focus' && f.endsAt && f.runStart && !f.nudged && Date.now() - f.runStart >= LONG_FOCUS_MS) {
        f.setNudged()
        if (claim(`nudge ${f.runStart}`)) {
          chime('anchor')
          const msg = 'You’ve been going a while. Maybe stand up, stretch and drink some water?'
          say(msg)
          if (document.hidden) void notify('A little pause?', msg, { tag: 'adhdial-nudge', hash: '#/focus' })
        }
      }
    }
    const t = setInterval(tick, 10_000)
    return () => clearInterval(t)
  }, [])
}
