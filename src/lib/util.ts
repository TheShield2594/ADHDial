import { addDays as addDayKeys, defaultSettings, logicalDay, safeDayStart } from '../../shared/model'

/** 12 hex chars from a CSPRNG. getRandomValues works on plain-HTTP LAN addresses too (randomUUID doesn't). */
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('')

/** The hour her day starts (Settings → "My day starts at"). Kept in step by the store. */
let dayStart = defaultSettings.dayStartsAt
export const setDayStart = (h: unknown) => {
  dayStart = safeDayStart(h)
}

/**
 * The day `d` belongs to, as YYYY-MM-DD in local time (not UTC — "today" must mean her today).
 * Hours before her day-start hour still count as the day before, same as on the server.
 */
export function dayKey(d: Date = new Date()): string {
  return logicalDay(d, undefined, dayStart)
}

export const addDays = addDayKeys

export function prettyDay(key: string): string {
  const today = dayKey()
  if (key === today) return 'Today'
  if (key === addDays(today, -1)) return 'Yesterday'
  if (key === addDays(today, 1)) return 'Tomorrow'
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

/** Clock time `minutes` from now — makes time concrete (time-blindness aid). */
export function clockIn(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

export function fmtMinutes(min: number): string {
  if (min < 60) return `${Math.round(min)}m`
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return m ? `${h}h ${m}m` : `${h}h`
}

export function greeting(): string {
  const h = new Date().getHours()
  if (h < 5) return 'Still up'
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

export function pick<T>(arr: T[]): T | undefined {
  return arr[Math.floor(Math.random() * arr.length)]
}

/**
 * One thought per line. Strips a list marker ("- ", "* ", "• ", "1. ", "2) ") only when it's
 * followed by a space, so "3pm call" or "2026 taxes" keep their numbers.
 */
export function parseLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
    .filter(Boolean)
}
