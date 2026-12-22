/**
 * ADHDial data model + every state change as a pure function.
 *
 * The browser and the server both run these exact functions. The browser applies an op
 * optimistically and sends `{ type, args }` to the server, which applies the same op to
 * the source of truth. MCP tools (Grok etc.) go through the same ops, so the app and the
 * assistant can never disagree about what "complete a task" means.
 *
 * Ops must be deterministic: ids, timestamps and "today" are passed in, never generated here.
 */

export type Energy = 'low' | 'medium' | 'high'
/**
 * inbox = unsorted brain dump; next = ready; doing = in progress; done; someday = parked idea;
 * waiting = someone or something else has to move first (Sam's numbers, a parcel, a reply)
 */
export type Status = 'inbox' | 'next' | 'doing' | 'done' | 'someday' | 'waiting'
export const STATUSES: Status[] = ['inbox', 'next', 'doing', 'done', 'someday', 'waiting']
export const ENERGIES: Energy[] = ['low', 'medium', 'high']

export interface Step {
  id: string
  text: string
  done: boolean
}

/**
 * How a task comes back once it's done. `weekday` means the next Monday–Friday.
 * `next` is the id of the copy that completing this one created, so un-ticking can take it back.
 */
export interface Repeat {
  every: number
  unit: 'day' | 'weekday' | 'week' | 'month'
  /** Monthly rules: the day of the month they're for, so the 31st stays the 31st after a short month */
  day?: number
  /** Weekly rules: only on these weekdays (0 = Sunday … 6 = Saturday), e.g. Mon + Thu */
  days?: number[]
  /**
   * `done`: the next date counts from the day it was finished ("water plants 3 days after I last
   * did"), not from the schedule. Default: from the schedule, so a bill on the 1st stays on the 1st.
   */
  from?: 'done'
  next?: string
}
export const REPEAT_UNITS: Repeat['unit'][] = ['day', 'weekday', 'week', 'month']

/** Where a task came from when it was pulled in from a connected app (Gmail, Todoist…). */
export interface TaskSource {
  app: string
  id: string
  link?: string
}

/** Something waiting in a connected app: a flagged email or an open task. Never stored — only offered. */
export interface ExternalItem {
  /** `${app}:${id}` — stable, so "keep" and "not for me" stick */
  key: string
  app: string
  appName: string
  kind: 'mail' | 'task'
  id: string
  title: string
  /** Sender for mail, list or project for tasks */
  detail?: string
  due?: string | null
  link?: string
}

export interface Task {
  id: string
  title: string
  notes: string
  status: Status
  projectId: string | null
  energy: Energy | null
  estimate: number | null // minutes
  spent: number // minutes, logged via Focus sessions
  steps: Step[]
  /** Day the task is planned for (YYYY-MM-DD, in the user's timezone) */
  plannedFor: string | null
  /** One of the day's "Big 3" */
  big: boolean
  due: string | null
  /** "Where I left off" breadcrumb so resuming is cheap */
  leftOff: string
  /** How many times its plan day came and went while it was still open */
  rolledOver: number
  /** The plan day already counted in `rolledOver`, so one missed day is only ever counted once */
  carriedFrom: string | null
  createdAt: number
  doneAt: number | null
  /** Set when the task was kept from a connected app, so it is never offered twice */
  source: TaskSource | null
  /** Recurring task: completing it creates the next one */
  repeat: Repeat | null
  /** Her own order within a list: lower comes first. New tasks get -createdAt, so newest is on top. */
  order: number
  /** Waiting status: who or what it's waiting on ("Sam's numbers") */
  waitingOn: string
  /** Waiting status: the day it comes back to Today to check on (YYYY-MM-DD) */
  followUp: string | null
  /** Snoozed: kept out of every list until this day (YYYY-MM-DD), when it shows up on Today */
  snoozedUntil: string | null
}

export interface Project {
  id: string
  name: string
  emoji: string
  color: string
  why: string
  archived: boolean
  createdAt: number
}

export interface Note {
  id: string
  title: string
  body: string
  pinned: boolean
  createdAt: number
  updatedAt: number
}

export interface CheckIn {
  energy: Energy
  mood: 1 | 2 | 3 | 4 | 5
  intention: string
}

export interface FocusLog {
  id: string
  taskId: string | null
  minutes: number
  at: number
}

export type FocusPhase = 'idle' | 'focus' | 'break'
/**
 * The running focus timer, shared by every device: start on the laptop, pause on the phone.
 * Only what the timer is lives here; what a device shows (warnings, the "done" dialog, the
 * parking lot) stays on that device.
 */
export interface FocusTimer {
  phase: FocusPhase
  /** The task the timer is for (chosen before starting; fixed while a focus block runs) */
  taskId: string | null
  /** Id of the current focus block: the focus log uses it, so two devices ending it count it once */
  blockId: string | null
  /** Epoch ms the current phase ends, while running */
  endsAt: number | null
  /** Ms left, while paused */
  pausedLeft: number | null
  /** Ms in the current phase */
  total: number
  /** When this unbroken run of focus began (blocks with only short gaps between them) */
  runStart: number | null
  /** The last moment a focus block was running, to tell a short gap from a real break */
  lastFocusAt: number | null
  /**
   * The last phase that ran out, and when. The server sends its "block done" reminder from this
   * too, so a device finishing the block first doesn't keep the reminder from the others.
   */
  ended: { phase: 'focus' | 'break'; at: number } | null
}
export const idleFocus: FocusTimer = { phase: 'idle', taskId: null, blockId: null, endsAt: null, pausedLeft: null, total: 0, runStart: null, lastFocusAt: null, ended: null }
/** Focus blocks with gaps shorter than this between them (a quick break, a pause) count as one run. */
export const RUN_GAP_MS = 10 * 60_000

export type Scheme = 'moonstone' | 'ocean' | 'sand' | 'lavender'
/** Which connected calendar gets time blocks. `auto`: Google when it's connected, else Outlook. */
export type BlockCalendar = 'auto' | 'googlecalendar' | 'outlook'
export const BLOCK_CALENDARS: BlockCalendar[] = ['auto', 'googlecalendar', 'outlook']
/** Minutes between time-anchor chimes, or 0 for none */
export const ANCHOR_INTERVALS = [0, 30, 60] as const

export interface Settings {
  theme: 'auto' | 'light' | 'dark'
  /** Colour mood. Meanings (blue=focus, green=done, red=urgent…) are the same in every scheme. */
  scheme: Scheme
  calm: boolean
  focusMinutes: number
  breakMinutes: number
  sound: boolean
  bigLimit: number
  wipLimit: number
  name: string
  /** IANA zone, set by the browser, so the server knows what "today" means */
  timezone: string
  /** Hour (0–12) a new day begins. Before it, it's still "yesterday", so late nights stay in one day. */
  dayStartsAt: number
  /** Hour (12–24) the planned part of the day ends; the timeline fits tasks before it */
  dayEndsAt: number
  /** Weekday (0 = Sunday) for a gentle weekly-review nudge on Today, or null for none */
  reviewDay: number | null
  /** Where time blocks are written when more than one calendar is connected */
  blockCalendar: BlockCalendar
  /** Time anchor: a soft chime every 30 or 60 minutes ("it's 3:30"), or 0 for off */
  timeAnchor: number
  /** Hours (0–24) the time anchor is on: from `anchorFrom` until `anchorTo` */
  anchorFrom: number
  anchorTo: number
  /** After about 90 minutes of unbroken focus, a gentle "stand up, drink some water" */
  focusNudge: boolean
  /*
   * Reminders, sent as push notifications to devices she turned them on for (Settings →
   * Reminders), so they arrive even when the app is closed. All opt-in; an hour is local time.
   */
  /** A focus block or break ended */
  remindFocus: boolean
  /** Hour for a morning heads-up about what's due today, or null for none */
  remindDueAt: number | null
  /** Hour for "Ready to pick today's three?", or null for none */
  remindBigAt: number | null
  /** Hour for a Wind Down reminder, or null for none */
  remindWindDownAt: number | null
  /** Do not disturb from this hour until `quietTo` (no scheduled reminders), or null for never */
  quietFrom: number | null
  quietTo: number
}

/** Something let go of: kept for {@link TRASH_DAYS} days so it can come back, then gone for good. */
export type Trashed<T> = T & { deletedAt: number }
export interface Trash {
  tasks: Trashed<Task>[]
  notes: Trashed<Note>[]
  /** A project remembers which tasks were in it, so restoring it links them again. */
  projects: Trashed<Project & { taskIds: string[] }>[]
}
/** How long let-go tasks, notes and projects can still be restored. */
export const TRASH_DAYS = 30
export const TRASH_MS = TRASH_DAYS * 86_400_000

export interface Data {
  tasks: Task[]
  projects: Project[]
  notes: Note[]
  checkIns: Record<string, CheckIn>
  focusLog: FocusLog[]
  shutdowns: Record<string, string>
  settings: Settings
  onboarded: boolean
  /** Keys of connected-app items the user said "not for me" to */
  hiddenExternal: string[]
  /** Weekly review: intentions for the week, keyed by that week's Monday (YYYY-MM-DD) */
  reviews: Record<string, string>
  /** Recently let go: tasks and notes that can still be restored. Never shown in any other list. */
  trash: Trash
  /** The focus timer, so it follows her from device to device */
  focus: FocusTimer
}

export type Draft = Partial<Omit<Task, 'id' | 'createdAt'>> & { title: string }

/** Six muted project colours — enough to tell apart, few enough not to overstimulate. */
export const PALETTE = ['#5B88B4', '#6E9F82', '#C79E58', '#8B84B6', '#5E9AA0', '#BF7468']

/** Projects created before the calm palette keep working, just quieter. */
const LEGACY_COLORS: Record<string, string> = {
  '#FF6B4A': '#BF7468',
  '#7C6CF2': '#8B84B6',
  '#2BB673': '#6E9F82',
  '#F2A93B': '#C79E58',
  '#3BA7F2': '#5B88B4',
  '#E85BA8': '#5E9AA0',
}
export const projectColor = (c: string) => LEGACY_COLORS[c.toUpperCase()] ?? c

export const defaultSettings: Settings = {
  theme: 'auto',
  scheme: 'moonstone',
  calm: false,
  focusMinutes: 20,
  breakMinutes: 5,
  sound: true,
  bigLimit: 3,
  wipLimit: 3,
  name: '',
  timezone: 'UTC',
  dayStartsAt: 4,
  dayEndsAt: 18,
  reviewDay: null,
  blockCalendar: 'auto',
  timeAnchor: 0,
  anchorFrom: 9,
  anchorTo: 17,
  focusNudge: false,
  remindFocus: true,
  remindDueAt: null,
  remindBigAt: null,
  remindWindDownAt: null,
  quietFrom: 22,
  quietTo: 7,
}

/* ───────────── dates ───────────── */

/** An hour from 12 to 24 for the end of the planned day, or the default. */
export function safeDayEnd(h: unknown): number {
  return typeof h === 'number' && Number.isFinite(h) ? Math.min(24, Math.max(12, Math.round(h))) : defaultSettings.dayEndsAt
}

/** A weekday 0–6, or null. */
export function safeWeekday(d: unknown): number | null {
  return typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6 ? d : null
}

/** A whole hour from 0 to 24, or `dflt`. */
const safeHour = (h: unknown, dflt: number) => (typeof h === 'number' && Number.isFinite(h) ? Math.min(24, Math.max(0, Math.round(h))) : dflt)

/** Settings from anywhere (a client patch, a backup), with every bounded field kept in range. */
function cleanSettings(s: Settings): Settings {
  return {
    ...s,
    timezone: safeTimeZone(s.timezone),
    dayStartsAt: safeDayStart(s.dayStartsAt),
    dayEndsAt: safeDayEnd(s.dayEndsAt),
    reviewDay: safeWeekday(s.reviewDay),
    blockCalendar: BLOCK_CALENDARS.includes(s.blockCalendar) ? s.blockCalendar : 'auto',
    timeAnchor: (ANCHOR_INTERVALS as readonly number[]).includes(s.timeAnchor) ? s.timeAnchor : 0,
    anchorFrom: safeHour(s.anchorFrom, defaultSettings.anchorFrom),
    anchorTo: safeHour(s.anchorTo, defaultSettings.anchorTo),
    focusNudge: !!s.focusNudge,
    remindFocus: s.remindFocus !== false,
    remindDueAt: safeClockHour(s.remindDueAt),
    remindBigAt: safeClockHour(s.remindBigAt),
    remindWindDownAt: safeClockHour(s.remindWindDownAt),
    quietFrom: safeClockHour(s.quietFrom),
    quietTo: safeClockHour(s.quietTo) ?? defaultSettings.quietTo,
  }
}

/** An hour on the clock, 0–23, or null. */
export const safeClockHour = (h: unknown): number | null => (typeof h === 'number' && Number.isInteger(h) && h >= 0 && h <= 23 ? h : null)

/** Is `hour` inside a quiet window from `from` until `to` (which may run past midnight)? */
export function inQuietHours(hour: number, from: number | null, to: number): boolean {
  if (from == null || from === to) return false
  return from < to ? hour >= from && hour < to : hour >= from || hour < to
}

/** A valid IANA zone, or 'UTC'. Settings come from clients and backups, so never trust them blindly. */
export function safeTimeZone(tz: unknown): string {
  if (typeof tz !== 'string' || !tz) return 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return tz
  } catch {
    return 'UTC'
  }
}

/** Calendar date (YYYY-MM-DD) of `d` in `timeZone` (defaults to the runtime's local zone). */
export function dayKey(d: Date = new Date(), timeZone?: string): string {
  if (!timeZone) {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: safeTimeZone(timeZone), year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** A whole hour from 0 to 12 (the latest a day may start), or the default. */
export function safeDayStart(h: unknown): number {
  return typeof h === 'number' && Number.isFinite(h) ? Math.min(12, Math.max(0, Math.round(h))) : defaultSettings.dayStartsAt
}

/**
 * The day `d` belongs to for this person: the calendar date, except that the hours before
 * `startsAt` still count as the day before. A 1 am wind-down is "tonight", not "tomorrow".
 * The browser, the server and the MCP all use this, so they always agree on what "today" is.
 */
export function logicalDay(d: Date = new Date(), timeZone?: string, startsAt: number = defaultSettings.dayStartsAt): string {
  // Compare wall-clock hours (not elapsed time), so DST changes don't move the boundary.
  const hour = timeZone
    ? Number(new Intl.DateTimeFormat('en-US', { timeZone: safeTimeZone(timeZone), hour: 'numeric', hourCycle: 'h23' }).format(d))
    : d.getHours()
  // (some engines print midnight as 24)
  const key = dayKey(d, timeZone)
  return hour % 24 < safeDayStart(startsAt) ? addDays(key, -1) : key
}

export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}

/** Day of the week of `key`: 0 = Sunday … 6 = Saturday. */
export const weekdayOf = (key: string) => new Date(`${key}T12:00:00Z`).getUTCDay()

/** The Monday on or before `key`: what a week is filed under. */
export const weekOf = (key: string) => addDays(key, -((weekdayOf(key) + 6) % 7))

/**
 * The week a weekly review sets intentions for: on Friday to Sunday that's the coming week,
 * earlier in the week it's this one. Filed under its Monday.
 */
export const reviewWeek = (today: string) => ([5, 6, 0].includes(weekdayOf(today)) ? weekOf(addDays(today, 7)) : weekOf(today))

/** Whole days from `a` to `b` (both YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  const t = (k: string) => {
    const [y, m, d] = k.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((t(b) - t(a)) / 86_400_000)
}

/* ───────────── repeating tasks ───────────── */

/** A repeat rule from anything (client patch, backup, MCP), or null if it isn't one. */
export function safeRepeat(r: unknown): Repeat | null {
  if (!r || typeof r !== 'object') return null
  const x = r as Record<string, unknown>
  if (!REPEAT_UNITS.includes(x.unit as Repeat['unit'])) return null
  const every = typeof x.every === 'number' && Number.isFinite(x.every) ? Math.min(365, Math.max(1, Math.round(x.every))) : 1
  const day = x.unit === 'month' && typeof x.day === 'number' && Number.isInteger(x.day) && x.day >= 1 && x.day <= 31 ? x.day : undefined
  const days =
    x.unit === 'week' && Array.isArray(x.days) ? [...new Set(x.days.filter((n): n is number => safeWeekday(n) !== null))].sort((a, b) => a - b) : []
  return {
    every,
    unit: x.unit as Repeat['unit'],
    ...(day ? { day } : {}),
    ...(days.length ? { days } : {}),
    ...(x.from === 'done' ? { from: 'done' as const } : {}),
    ...(typeof x.next === 'string' && x.next ? { next: x.next } : {}),
  }
}

/** The rule alone, without the link to a copy it left behind. */
export function repeatRule(r: Repeat): Repeat {
  const { next: _n, ...rule } = r
  void _n
  return rule
}

/** `n` months after `key`'s month, on `day` (or that month's last day when it's shorter). */
function addMonths(key: string, n: number, day: number): string {
  const [y, m] = key.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1 + n, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(day, last))
  return first.toISOString().slice(0, 10)
}

/** One step of a day/weekday/week rule from `key`. */
function stepRepeat(key: string, r: Repeat): string {
  const n = Math.max(1, r.every)
  if (r.unit === 'day') return addDays(key, n)
  if (r.unit === 'week') return addDays(key, 7 * n)
  if (r.unit === 'weekday') {
    let k = key
    for (let i = 0; i < n; i++) {
      do k = addDays(k, 1)
      while ([0, 6].includes(new Date(`${k}T12:00:00Z`).getUTCDay()))
    }
    return k
  }
  return addDays(key, 7 * n)
}

/**
 * The next date a repeating task is due back: at least one step after its schedule (`anchor`), so
 * a monthly bill stays on the 1st, and never today or earlier, so missed ones are skipped, never
 * piled up. Months are counted from the anchor's month on the rule's day (Jan 31 → Feb 28 → Mar 31).
 */
export function nextOccurrence(r: Repeat, anchor: string, today: string): string {
  if (r.unit === 'month') {
    const day = r.day ?? Number(anchor.slice(8, 10))
    for (let i = 1; i < 2000; i++) {
      const k = addMonths(anchor, i * Math.max(1, r.every), day)
      if (k > today) return k
    }
    return addDays(today, 1)
  }
  if (r.unit === 'week' && r.days?.length) {
    // Chosen weekdays, in every Nth week counted from the anchor's week (weeks start on Monday).
    const start = weekOf(anchor)
    const n = Math.max(1, r.every)
    for (let k = addDays(anchor, 1), i = 0; i < 5000; k = addDays(k, 1), i++) {
      const week = Math.floor(daysBetween(start, k) / 7)
      if (k > today && week % n === 0 && r.days.includes(weekdayOf(k))) return k
    }
    return addDays(today, 1)
  }
  let k = stepRepeat(anchor, r)
  for (let i = 0; i < 5000 && k <= today; i++) k = stepRepeat(k, r)
  return k > today ? k : addDays(today, 1)
}

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function repeatLabel(r: Repeat): string {
  let base: string
  if (r.unit === 'weekday') base = r.every === 1 ? 'Every weekday' : `Every ${r.every} weekdays`
  else if (r.unit === 'week' && r.days?.length) {
    // Monday-first, the way a week is read
    const names = [...r.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEKDAY_SHORT[d])
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}` : names[0]
    base = r.every === 1 ? `Every ${list}` : `Every ${r.every} weeks on ${list}`
  } else if (r.every === 1) base = { day: 'Every day', week: 'Every week', month: 'Every month' }[r.unit]
  else base = `Every ${r.every} ${r.unit}s`
  return r.from === 'done' ? `${base}, after I finish` : base
}

/** The fresh copy a repeating task leaves behind when it's done: same task, clean slate, next date. */
function nextRepeat(t: Task, r: Repeat, nextId: string, today: string, now: number): Task {
  // "After I finish" counts from today; otherwise from the schedule it was on.
  const fromDone = r.from === 'done'
  const anchor = fromDone ? today : t.due ?? t.plannedFor ?? today
  const next = nextOccurrence(r, anchor, today)
  const shift = (k: string | null) => (k ? (fromDone ? next : addDays(k, daysBetween(anchor, next))) : null)
  let plannedFor = t.plannedFor ? shift(t.plannedFor) : t.due ? null : next
  if (plannedFor && plannedFor <= today) plannedFor = addDays(today, 1)
  return newTask(nextId, now, {
    title: t.title,
    notes: t.notes,
    status: t.status === 'someday' ? 'someday' : 'next',
    projectId: t.projectId,
    energy: t.energy,
    estimate: t.estimate,
    steps: t.steps.map((s, i) => ({ id: `${nextId}-${i}`, text: s.text, done: false })),
    plannedFor,
    due: shift(t.due),
    repeat: {
      ...repeatRule(r),
      // A monthly rule remembers its day, so the 31st stays the 31st (not for "after I finish")
      ...(r.unit === 'month' && !fromDone ? { day: r.day ?? Number(anchor.slice(8, 10)) } : {}),
    },
    order: t.order,
  })
}

/**
 * A copy a repeating task left behind that nobody has touched since, so taking it back loses
 * nothing. Started, edited, timed or partly-ticked copies are never removed.
 */
function isUntouchedCopy(copy: Task, original: Task): boolean {
  return (
    (copy.status === 'next' || copy.status === 'someday') &&
    !copy.big &&
    copy.spent === 0 &&
    copy.leftOff === '' &&
    copy.title === original.title &&
    copy.notes === original.notes &&
    copy.projectId === original.projectId &&
    copy.energy === original.energy &&
    copy.estimate === original.estimate &&
    copy.steps.length === original.steps.length &&
    copy.steps.every((s, i) => !s.done && s.text === original.steps[i]?.text)
  )
}

/* ───────────── connected apps ───────────── */

const HIDDEN_EXTERNAL_MAX = 500
export const externalKey = (s: TaskSource | null | undefined) => (s ? `${s.app}:${s.id}` : '')

/** Connected-app items that are neither already kept as a task nor dismissed. */
export function freshExternal(d: Pick<Data, 'tasks' | 'hiddenExternal'>, items: ExternalItem[]): ExternalItem[] {
  const taken = new Set([...(d.hiddenExternal ?? []), ...d.tasks.map((t) => externalKey(t.source)).filter(Boolean)])
  return items.filter((i) => !taken.has(i.key))
}

/** The draft that "keep" turns an item into: straight to the inbox, no decisions needed. */
export const externalDraft = (i: ExternalItem): Draft => ({
  title: i.kind === 'mail' ? `Reply: ${i.title}` : i.title,
  status: 'inbox',
  notes: [i.detail && (i.kind === 'mail' ? `From ${i.detail}` : i.detail), i.link].filter(Boolean).join('\n'),
  due: i.due ?? null,
  source: { app: i.app, id: i.id, ...(i.link ? { link: i.link } : {}) },
})

/**
 * Something shared to ADHDial from another app (the share sheet): straight into the brain dump,
 * no questions. Apps put a link in `url`, in `text`, or both; the title is the first thing
 * that reads like words, and anything else goes in the notes.
 */
export function sharedDraft(input: { title?: string | null; text?: string | null; url?: string | null }): Draft | null {
  const clean = (v: string | null | undefined) => (typeof v === 'string' ? v.trim().slice(0, 10_000) : '')
  const title = clean(input.title)
  const text = clean(input.text)
  let url = clean(input.url)
  if (!url) url = text.match(/https?:\/\/\S+/)?.[0] ?? ''
  const words = text.replace(url, '').trim()
  const lines = words.split('\n').map((l) => l.trim()).filter(Boolean)
  const head = title || lines[0] || url
  if (!head) return null
  const rest = title ? lines : lines.slice(1)
  // A long title is shortened, so the whole of it is kept in the notes: nothing shared is lost.
  const clipped = head.length > 300
  const notes = [...(clipped ? [head] : []), ...rest, url && url !== head ? url : ''].filter(Boolean).join('\n')
  return { title: clipped ? `${head.slice(0, 298)}…` : head, status: 'inbox', notes }
}

/* ───────────── factories ───────────── */

export function newTask(id: string, now: number, d: Draft): Task {
  return {
    id,
    notes: '',
    status: 'inbox',
    projectId: null,
    energy: null,
    estimate: null,
    spent: 0,
    steps: [],
    plannedFor: null,
    big: false,
    due: null,
    leftOff: '',
    rolledOver: 0,
    carriedFrom: null,
    createdAt: now,
    doneAt: null,
    source: null,
    repeat: null,
    order: -now,
    waitingOn: '',
    followUp: null,
    snoozedUntil: null,
    ...d,
  }
}

export function emptyData(): Data {
  return {
    tasks: [],
    projects: [],
    notes: [],
    checkIns: {},
    focusLog: [],
    shutdowns: {},
    settings: { ...defaultSettings },
    onboarded: false,
    hiddenExternal: [],
    reviews: {},
    trash: { tasks: [], notes: [], projects: [] },
    focus: idleFocus,
  }
}

/** Friendly starter content so a first-time user isn't staring at a blank page. */
export function seedData(today: string, idGen: () => string, now = Date.now()): Data {
  const home: Project = { id: idGen(), name: 'Home base', emoji: '🏡', color: PALETTE[2], why: 'A calm house = a calmer head.', archived: false, createdAt: now }
  const work: Project = { id: idGen(), name: 'Work', emoji: '💼', color: PALETTE[1], why: 'Show up, do good work, log off on time.', archived: false, createdAt: now }
  const t = (title: string, extra: Partial<Task> = {}) => newTask(idGen(), now, { title, status: 'next', ...extra })
  return {
    ...emptyData(),
    projects: [home, work],
    tasks: [
      t('Take a tour of ADHDial', {
        plannedFor: today,
        big: true,
        energy: 'low',
        estimate: 5,
        steps: [
          { id: idGen(), text: 'Tap a task to open it', done: false },
          { id: idGen(), text: 'Press ⌘K / Ctrl+K to brain-dump anything', done: false },
          { id: idGen(), text: 'Hit ▶ Focus on a task to start a timer', done: false },
        ],
      }),
      t('Reply to the email that’s been sitting there', { projectId: work.id, energy: 'medium', estimate: 10, plannedFor: today }),
      t('Prep slides for Thursday', { projectId: work.id, energy: 'high', estimate: 45, steps: [{ id: idGen(), text: 'Open last month’s deck', done: false }] }),
      t('Laundry: just start one load', { projectId: home.id, energy: 'low', estimate: 5 }),
      t('Book dentist appointment', { status: 'inbox', energy: 'low', estimate: 5 }),
      t('Learn watercolor?', { status: 'someday', projectId: home.id }),
    ],
    notes: [
      {
        id: idGen(),
        title: 'How my brain works best',
        pinned: true,
        createdAt: now,
        updatedAt: now,
        body: 'A living note about me. #me\n\n- Best focus time: \n- Things that help me start: \n- Things that drain me: \n\nLink to other notes like [[Ideas parking lot]].',
      },
      { id: idGen(), title: 'Ideas parking lot', pinned: false, createdAt: now, updatedAt: now, body: 'Ideas go here so they stop buzzing around. #ideas\n' },
    ],
  }
}

/* ───────────── ops ───────────── */

const mapTask = (d: Data, id: string, f: (t: Task) => Task): Data => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? f(t) : t)) })

/**
 * One more carry if the day this task was planned for is `lastPast` or earlier (so it came and
 * went with the task still open), unless that day was counted already.
 */
function countCarry(t: Task, lastPast: string): Task {
  if (!t.plannedFor || t.plannedFor > lastPast || t.carriedFrom === t.plannedFor || t.status === 'done') return t
  return { ...t, rolledOver: t.rolledOver + 1, carriedFrom: t.plannedFor }
}

/** Times carried, including a plan day that has passed but hasn't been counted yet. */
export function carryCount(t: Task, today: string): number {
  return countCarry(t, addDays(today, -1)).rolledOver
}

/** Carried this many times, it's worth a gentle "break it down, park it, or let it go?" */
export const CARRY_PROMPT_AT = 3

const trashOf = (d: Data): Trash => ({ tasks: d.trash?.tasks ?? [], notes: d.trash?.notes ?? [], projects: d.trash?.projects ?? [] })
const inTrash = (d: Data, kind: keyof Trash, id: string) => trashOf(d)[kind].some((x) => x.id === id)
/** The item without its let-go time (anything restored is live again). */
const strip = <T extends object>(x: T): T => {
  const { deletedAt: _d, ...rest } = x as T & { deletedAt?: number }
  void _d
  return rest as T
}

export const ops = {
  // "add" ops are idempotent (same id twice = no-op), so a retried sync batch can't duplicate anything.
  // A draft kept from a connected app is also a no-op if that same email/task is already here.
  addTask: (d: Data, a: { id: string; now: number; draft: Draft }): Data =>
    // (also when it was let go since: a retried add must never bring it back)
    d.tasks.some((t) => t.id === a.id || (!!a.draft.source && externalKey(t.source) === externalKey(a.draft.source))) || inTrash(d, 'tasks', a.id)
      ? d
      : { ...d, tasks: [newTask(a.id, a.now, a.draft), ...d.tasks] },
  updateTask: (d: Data, a: { id: string; patch: Partial<Task> }): Data => {
    // never let a patch change identity
    const { id: _ignore, createdAt: _c, ...patch } = a.patch
    void _ignore
    void _c
    return mapTask(d, a.id, (t) => {
      // Waiting on someone else takes it off today's plan: it comes back on its follow-up day instead.
      const waiting = patch.status === 'waiting' && t.status !== 'waiting' ? { plannedFor: null, big: false } : {}
      if (!('repeat' in patch)) return { ...t, ...patch, ...waiting }
      // Changing the rule of a finished task keeps its link to the copy it left behind.
      const r = safeRepeat(patch.repeat)
      const next = t.repeat?.next
      return { ...t, ...patch, ...waiting, repeat: r && next ? { ...r, next } : r }
    })
  },
  /**
   * Put tasks in her own order. `ids` is a list as she now sees it (top first); those tasks swap
   * their order values among themselves, so tasks that aren't in this list keep their place.
   */
  reorderTasks: (d: Data, a: { ids: string[] }): Data => {
    const ids = [...new Set(Array.isArray(a.ids) ? a.ids : [])].filter((id) => d.tasks.some((t) => t.id === id))
    if (ids.length < 2) return d
    const slots = ids.map((id) => d.tasks.find((t) => t.id === id)!.order).sort((x, y) => x - y)
    // Ties would leave the order up to chance, so nudge them apart.
    for (let i = 1; i < slots.length; i++) if (slots[i] <= slots[i - 1]) slots[i] = slots[i - 1] + 1
    const at = new Map(ids.map((id, i) => [id, slots[i]]))
    return { ...d, tasks: d.tasks.map((t) => (at.has(t.id) && at.get(t.id) !== t.order ? { ...t, order: at.get(t.id)! } : t)) }
  },
  /**
   * Let go: into Recently let go for 30 days, where it can be restored. Without `now` (or with
   * `forever`) it's gone at once, which is what turning a task into a note does.
   */
  deleteTask: (d: Data, a: { id: string; now?: number; forever?: boolean }): Data => {
    const t = d.tasks.find((x) => x.id === a.id)
    if (!t) return d
    const tasks = d.tasks.filter((x) => x.id !== a.id)
    if (a.forever || typeof a.now !== 'number') return { ...d, tasks }
    const trash = trashOf(d)
    return { ...d, tasks, trash: { ...trash, tasks: [{ ...t, deletedAt: a.now }, ...trash.tasks.filter((x) => x.id !== a.id)] } }
  },
  /** Undo: put a task back exactly as it was (a no-op if it's still there). */
  restoreTask: (d: Data, a: { task: Task }): Data => {
    if (!a.task || typeof a.task.id !== 'string' || d.tasks.some((t) => t.id === a.task.id)) return d
    const trash = trashOf(d)
    // Its project may have gone while it was away: then it comes back without one.
    const t = normalizeTask(strip(a.task))
    const task = t.projectId && !d.projects.some((p) => p.id === t.projectId) ? { ...t, projectId: null } : t
    return { ...d, tasks: [task, ...d.tasks], trash: { ...trash, tasks: trash.tasks.filter((x) => x.id !== a.task.id) } }
  },
  /** Back from Recently let go, as it was when it was let go. */
  undeleteTask: (d: Data, a: { id: string }): Data => {
    const t = trashOf(d).tasks.find((x) => x.id === a.id)
    return t ? ops.restoreTask(d, { task: strip(t) }) : d
  },
  /**
   * Done. A repeating task also leaves its next copy behind, which needs `today` and `nextId`
   * (passed in, so the browser and server create the very same task).
   */
  completeTask: (d: Data, a: { id: string; now: number; today?: string; nextId?: string }): Data => {
    const t = d.tasks.find((x) => x.id === a.id)
    if (!t || t.status === 'done') return d
    const done: Task = { ...t, status: 'done', doneAt: a.now, steps: t.steps.map((s) => ({ ...s, done: true })) }
    const r = safeRepeat(t.repeat)
    if (!r || !a.today || !a.nextId || d.tasks.some((x) => x.id === a.nextId)) return mapTask(d, a.id, () => done)
    const next = nextRepeat(t, r, a.nextId, a.today, a.now)
    return { ...d, tasks: [next, ...d.tasks.map((x) => (x.id === a.id ? { ...done, repeat: { ...r, next: a.nextId! } } : x))] }
  },
  /**
   * Not done after all. For a repeating task, the copy it left behind goes away again, unless
   * it's been started or edited. `restore` (from Undo) puts back the status, step ticks and
   * breadcrumb it had before; steps added since are kept.
   */
  reopenTask: (d: Data, a: { id: string; restore?: { status?: Status; steps?: Record<string, boolean>; leftOff?: string } }): Data => {
    const t = d.tasks.find((x) => x.id === a.id)
    if (!t) return d
    const nextId = t.repeat?.next
    const spawned = nextId ? d.tasks.find((x) => x.id === nextId) : undefined
    const drop = !!spawned && isUntouchedCopy(spawned, t)
    const r = a.restore ?? {}
    const status: Status = r.status && STATUSES.includes(r.status) && r.status !== 'done' ? r.status : 'next'
    const ticks = r.steps && typeof r.steps === 'object' ? r.steps : null
    const { next: _n, ...rule } = t.repeat ?? { every: 1, unit: 'day' as const }
    void _n
    const reopened: Task = {
      ...t,
      status,
      doneAt: null,
      repeat: t.repeat ? rule : null,
      steps: ticks ? t.steps.map((s) => (s.id in ticks ? { ...s, done: !!ticks[s.id] } : s)) : t.steps,
      ...(typeof r.leftOff === 'string' ? { leftOff: r.leftOff } : {}),
    }
    return { ...d, tasks: d.tasks.filter((x) => !(drop && x.id === nextId)).map((x) => (x.id === a.id ? reopened : x)) }
  },
  toggleStep: (d: Data, a: { taskId: string; stepId: string }): Data =>
    mapTask(d, a.taskId, (t) => ({ ...t, steps: t.steps.map((s) => (s.id === a.stepId ? { ...s, done: !s.done } : s)) })),
  addStep: (d: Data, a: { taskId: string; id: string; text: string }): Data =>
    mapTask(d, a.taskId, (t) => (t.steps.some((s) => s.id === a.id) ? t : { ...t, steps: [...t.steps, { id: a.id, text: a.text, done: false }] })),
  removeStep: (d: Data, a: { taskId: string; stepId: string }): Data =>
    mapTask(d, a.taskId, (t) => ({ ...t, steps: t.steps.filter((s) => s.id !== a.stepId) })),
  editStep: (d: Data, a: { taskId: string; stepId: string; text: string }): Data =>
    mapTask(d, a.taskId, (t) => ({ ...t, steps: t.steps.map((s) => (s.id === a.stepId ? { ...s, text: a.text } : s)) })),
  /** Move a step to position `to` (0 = first). */
  moveStep: (d: Data, a: { taskId: string; stepId: string; to: number }): Data =>
    mapTask(d, a.taskId, (t) => {
      const from = t.steps.findIndex((s) => s.id === a.stepId)
      const to = Math.min(t.steps.length - 1, Math.max(0, Math.round(Number(a.to) || 0)))
      if (from < 0 || from === to) return t
      const steps = [...t.steps]
      const [s] = steps.splice(from, 1)
      steps.splice(to, 0, s)
      return { ...t, steps }
    }),
  /** Plan for `today` (or another day, for a time block). `asOf` is the real today when they differ. */
  planForToday: (d: Data, a: { id: string; today: string; big?: boolean; asOf?: string }): Data => {
    const bigCount = d.tasks.filter((t) => t.plannedFor === a.today && t.big && t.status !== 'done' && t.id !== a.id).length
    const asBig = !!a.big && bigCount < d.settings.bigLimit
    return mapTask(d, a.id, (t) => ({
      // Keeping something from an earlier day counts as carrying it.
      ...countCarry(t, addDays(a.asOf && a.asOf < a.today ? a.asOf : a.today, -1)),
      plannedFor: a.today,
      big: asBig,
      // Planning it means it's ready: out of the brain dump, Someday, or waiting.
      status: t.status === 'inbox' || t.status === 'someday' || t.status === 'waiting' ? 'next' : t.status,
      snoozedUntil: null,
    }))
  },
  unplan: (d: Data, a: { id: string }): Data => mapTask(d, a.id, (t) => ({ ...t, plannedFor: null, big: false, snoozedUntil: null })),
  /** "Tomorrow": counts as a carry, unless the day it was planned for was already counted. */
  rollOver: (d: Data, a: { id: string; today: string }): Data =>
    mapTask(d, a.id, (t) => ({ ...countCarry(t, a.today), plannedFor: addDays(a.today, 1), big: false, snoozedUntil: null })),
  /**
   * "Not until then": out of every list until `until`, when it shows up on Today. Like planning
   * it for that day, so it's ready (out of the brain dump, Someday or waiting) and keeps its carries.
   * A day that isn't after `today` just plans it for today.
   */
  snoozeTask: (d: Data, a: { id: string; until: string; today: string }): Data => {
    if (a.until <= a.today) return ops.planForToday(d, { id: a.id, today: a.today })
    return mapTask(d, a.id, (t) =>
      t.status === 'done'
        ? t
        : {
            ...countCarry(t, addDays(a.today, -1)),
            plannedFor: a.until,
            big: false,
            snoozedUntil: a.until,
            status: t.status === 'inbox' || t.status === 'someday' || t.status === 'waiting' ? 'next' : t.status,
          },
    )
  },
  /** Back in the lists now; its plan day stays as it was. */
  unsnoozeTask: (d: Data, a: { id: string }): Data => mapTask(d, a.id, (t) => (t.snoozedUntil ? { ...t, snoozedUntil: null } : t)),
  /**
   * A task planned for an earlier day is still open: count that day once, however often this
   * runs and on however many devices. Its plan stays put, so "Came along from before" still asks.
   */
  carryForward: (d: Data, a: { id: string; today: string }): Data => {
    const t = d.tasks.find((x) => x.id === a.id)
    const counted = t && countCarry(t, addDays(a.today, -1))
    return !t || counted === t ? d : mapTask(d, a.id, () => counted!)
  },

  addProject: (d: Data, a: { id: string; now: number; project: Partial<Project> & { name: string } }): Data =>
    d.projects.some((p) => p.id === a.id) || inTrash(d, 'projects', a.id) ? d : {
    ...d,
    projects: [
      ...d.projects,
      { emoji: '✨', color: PALETTE[d.projects.length % PALETTE.length], why: '', archived: false, ...a.project, id: a.id, createdAt: a.now },
    ],
  },
  updateProject: (d: Data, a: { id: string; patch: Partial<Project> }): Data => ({
    ...d,
    projects: d.projects.map((p) => (p.id === a.id ? { ...p, ...a.patch, id: p.id } : p)),
  }),
  /** Its tasks stay, without a project. Into Recently let go for 30 days (gone at once without `now`). */
  deleteProject: (d: Data, a: { id: string; now?: number }): Data => {
    const p = d.projects.find((x) => x.id === a.id)
    if (!p) return d
    const taskIds = d.tasks.filter((t) => t.projectId === a.id).map((t) => t.id)
    const next = {
      ...d,
      projects: d.projects.filter((x) => x.id !== a.id),
      tasks: d.tasks.map((t) => (t.projectId === a.id ? { ...t, projectId: null } : t)),
    }
    if (typeof a.now !== 'number') return next
    const trash = trashOf(d)
    return { ...next, trash: { ...trash, projects: [{ ...p, taskIds, deletedAt: a.now }, ...trash.projects.filter((x) => x.id !== a.id)] } }
  },
  /** Undo a project delete: the project comes back and so do its tasks' links to it. */
  restoreProject: (d: Data, a: { project: Project; taskIds: string[] }): Data => {
    if (!a.project || typeof a.project.id !== 'string' || d.projects.some((p) => p.id === a.project.id)) return d
    const ids = new Set(Array.isArray(a.taskIds) ? a.taskIds : [])
    const trash = trashOf(d)
    const relink = <T extends Task>(t: T): T => (ids.has(t.id) && !t.projectId ? { ...t, projectId: a.project.id } : t)
    return {
      ...d,
      projects: [...d.projects, a.project],
      tasks: d.tasks.map(relink),
      // Its tasks may be in Recently let go themselves: link those too, for when they come back.
      trash: { ...trash, tasks: trash.tasks.map(relink), projects: trash.projects.filter((x) => x.id !== a.project.id) },
    }
  },
  /** Back from Recently let go. Tasks moved to another project since then stay where they are. */
  undeleteProject: (d: Data, a: { id: string }): Data => {
    const p = trashOf(d).projects.find((x) => x.id === a.id)
    if (!p) return d
    const { taskIds, ...project } = strip(p)
    return ops.restoreProject(d, { project, taskIds })
  },

  addNote: (d: Data, a: { id: string; now: number; note?: Partial<Note> }): Data =>
    d.notes.some((n) => n.id === a.id) || inTrash(d, 'notes', a.id) ? d : { ...d, notes: [{ title: '', body: '', pinned: false, ...a.note, id: a.id, createdAt: a.now, updatedAt: a.now }, ...d.notes] },
  updateNote: (d: Data, a: { id: string; now: number; patch: Partial<Note> }): Data => ({
    ...d,
    notes: d.notes.map((n) => (n.id === a.id ? { ...n, ...a.patch, id: n.id, updatedAt: a.now } : n)),
  }),
  /** Into Recently let go for 30 days (gone at once without `now`, or with `forever`). */
  deleteNote: (d: Data, a: { id: string; now?: number; forever?: boolean }): Data => {
    const n = d.notes.find((x) => x.id === a.id)
    if (!n) return d
    const notes = d.notes.filter((x) => x.id !== a.id)
    if (a.forever || typeof a.now !== 'number') return { ...d, notes }
    const trash = trashOf(d)
    return { ...d, notes, trash: { ...trash, notes: [{ ...n, deletedAt: a.now }, ...trash.notes.filter((x) => x.id !== a.id)] } }
  },
  restoreNote: (d: Data, a: { note: Note }): Data => {
    if (!a.note || typeof a.note.id !== 'string' || d.notes.some((n) => n.id === a.note.id)) return d
    const trash = trashOf(d)
    return { ...d, notes: [strip(a.note), ...d.notes], trash: { ...trash, notes: trash.notes.filter((x) => x.id !== a.note.id) } }
  },
  undeleteNote: (d: Data, a: { id: string }): Data => {
    const n = trashOf(d).notes.find((x) => x.id === a.id)
    return n ? ops.restoreNote(d, { note: strip(n) }) : d
  },
  /**
   * Clear out Recently let go: everything let go before `before` (the server does this daily
   * with 30 days ago), or just the items in `ids` ("Delete now").
   */
  purgeTrash: (d: Data, a: { before?: number; ids?: string[] }): Data => {
    const trash = trashOf(d)
    const ids = new Set(Array.isArray(a.ids) ? a.ids : [])
    const keep = <T extends { id: string; deletedAt: number }>(x: T) => !ids.has(x.id) && !(typeof a.before === 'number' && x.deletedAt < a.before)
    const tasks = trash.tasks.filter(keep)
    const notes = trash.notes.filter(keep)
    const projects = trash.projects.filter(keep)
    const same = tasks.length === trash.tasks.length && notes.length === trash.notes.length && projects.length === trash.projects.length
    return same ? d : { ...d, trash: { tasks, notes, projects } }
  },

  checkIn: (d: Data, a: { day: string; checkIn: CheckIn }): Data => ({ ...d, checkIns: { ...d.checkIns, [a.day]: a.checkIn } }),
  // The id is the focus block's id, so two tabs (or a retry) logging the same block count it once.
  logFocus: (d: Data, a: { id: string; taskId: string | null; minutes: number; now: number }): Data =>
    d.focusLog.some((f) => f.id === a.id) ? d : {
    ...d,
    focusLog: [...d.focusLog, { id: a.id, taskId: a.taskId, minutes: a.minutes, at: a.now }],
    tasks: a.taskId ? d.tasks.map((t) => (t.id === a.taskId ? { ...t, spent: t.spent + a.minutes } : t)) : d.tasks,
  },
  saveShutdown: (d: Data, a: { day: string; text: string }): Data => ({ ...d, shutdowns: { ...d.shutdowns, [a.day]: a.text } }),
  /** Weekly review: her intentions, filed under the week's Monday. */
  saveReview: (d: Data, a: { week: string; text: string }): Data => ({ ...d, reviews: { ...(d.reviews ?? {}), [weekOf(a.week)]: a.text } }),
  updateSettings: (d: Data, a: { patch: Partial<Settings> }): Data => ({ ...d, settings: cleanSettings({ ...d.settings, ...a.patch }) }),
  finishOnboarding: (d: Data, a: { name: string }): Data => ({ ...d, onboarded: true, settings: { ...d.settings, name: a.name } }),
  /** "Not for me": stop offering this connected-app item. Bounded, so it can't grow forever. */
  hideExternal: (d: Data, a: { key: string }): Data =>
    typeof a.key !== 'string' || !a.key || (d.hiddenExternal ?? []).includes(a.key) ? d : { ...d, hiddenExternal: [...(d.hiddenExternal ?? []), a.key].slice(-HIDDEN_EXTERNAL_MAX) },
  importAll: (_d: Data, a: { data: Data }): Data => normalize(a.data),

  /* The focus timer. `now` is passed in, so every device and the server agree to the millisecond. */

  /** Start a focus block or a break. A focus block brings a fresh `blockId`; starting the same one twice is a no-op. */
  startFocus: (d: Data, a: { phase: 'focus' | 'break'; minutes: number; now: number; blockId?: string }): Data => {
    const f = d.focus ?? idleFocus
    if (a.phase === 'focus' && a.blockId && f.blockId === a.blockId && f.phase !== 'idle') return d
    const ms = Math.round(Math.min(600, Math.max(1, Number(a.minutes) || 1)) * 60_000)
    // A new run of focus begins unless the last block ended only moments ago.
    const fresh = !f.runStart || !f.lastFocusAt || a.now - f.lastFocusAt >= RUN_GAP_MS
    const run = a.phase === 'focus' ? (fresh ? { runStart: a.now, lastFocusAt: a.now } : { lastFocusAt: a.now }) : {}
    return {
      ...d,
      focus: { ...f, phase: a.phase, blockId: a.phase === 'focus' ? (a.blockId ?? f.blockId) : f.blockId, total: ms, endsAt: a.now + ms, pausedLeft: null, ...run },
    }
  },
  pauseFocus: (d: Data, a: { now: number }): Data => {
    const f = d.focus ?? idleFocus
    if (f.phase === 'idle' || f.endsAt == null) return d
    return { ...d, focus: { ...f, pausedLeft: Math.max(0, f.endsAt - a.now), endsAt: null, ...(f.phase === 'focus' ? { lastFocusAt: a.now } : {}) } }
  },
  resumeFocus: (d: Data, a: { now: number }): Data => {
    const f = d.focus ?? idleFocus
    if (f.phase === 'idle' || f.pausedLeft == null) return d
    // A long pause was a real break: the run starts again.
    const run = f.phase === 'focus' && (!f.lastFocusAt || a.now - f.lastFocusAt >= RUN_GAP_MS) ? { runStart: a.now, lastFocusAt: a.now } : {}
    return { ...d, focus: { ...f, endsAt: a.now + f.pausedLeft, pausedLeft: null, ...run } }
  },
  extendFocus: (d: Data, a: { minutes: number }): Data => {
    const f = d.focus ?? idleFocus
    if (f.phase === 'idle') return d
    const add = Math.round(Math.min(120, Math.max(1, Number(a.minutes) || 1)) * 60_000)
    return {
      ...d,
      focus: { ...f, total: f.total + add, endsAt: f.endsAt != null ? f.endsAt + add : null, pausedLeft: f.pausedLeft != null ? f.pausedLeft + add : null },
    }
  },
  /** Stopped early (any device). */
  stopFocus: (d: Data, a: { now: number }): Data => {
    const f = d.focus ?? idleFocus
    if (f.phase === 'idle') return d
    // Stopped after it had already run out: the focus ended when the time did.
    const last = f.endsAt != null ? Math.min(a.now, f.endsAt) : null
    return { ...d, focus: { ...f, phase: 'idle', endsAt: null, pausedLeft: null, total: 0, ...(f.phase === 'focus' && last != null ? { lastFocusAt: last } : {}) } }
  },
  /**
   * The time ran out. `endsAt` names the phase that ended, so a block that was extended or
   * restarted elsewhere in the meantime is left alone, and two devices finishing it is one finish.
   */
  finishFocus: (d: Data, a: { endsAt: number; now: number }): Data => {
    const f = d.focus ?? idleFocus
    if (f.phase === 'idle' || f.endsAt !== a.endsAt) return d
    // The block ended when its time ran out, however late a device noticed.
    return {
      ...d,
      focus: { ...f, phase: 'idle', endsAt: null, pausedLeft: null, total: 0, ended: { phase: f.phase, at: a.endsAt }, ...(f.phase === 'focus' ? { lastFocusAt: a.endsAt } : {}) },
    }
  },
  /** A running focus block belongs to the task it started with; switch tasks between blocks. */
  setFocusTask: (d: Data, a: { taskId: string | null }): Data => {
    const f = d.focus ?? idleFocus
    if (f.phase === 'focus' || f.taskId === a.taskId) return d
    return { ...d, focus: { ...f, taskId: a.taskId ?? null } }
  },
}

export type Ops = typeof ops
export type OpType = keyof Ops
export type Op = { [K in OpType]: { type: K; args: Parameters<Ops[K]>[1] } }[OpType]

export function applyOp(d: Data, op: Op): Data {
  const fn = ops[op.type] as (d: Data, a: unknown) => Data
  if (!fn) throw new Error(`Unknown op: ${String(op.type)}`)
  return fn(d, op.args)
}

/** The ops at the front of the queue that fit in one request. Always at least one. */
export function takeBatch<T>(pending: T[], limit: number, maxBytes: number): T[] {
  const out: T[] = []
  // Real request size: UTF-8 bytes of {"ops":[…]}, commas included (non-Latin text is 2–4 bytes a character).
  const enc = new TextEncoder()
  let bytes = '{"ops":[]}'.length
  for (const op of pending) {
    const n = enc.encode(JSON.stringify(op)).length + (out.length ? 1 : 0)
    if (out.length >= limit || (out.length && bytes + n > maxBytes)) break
    out.push(op)
    bytes += n
  }
  return out
}

/**
 * Queue `op` after `pending`. Typing sends one edit per keystroke, so an edit to the same
 * task, note, project or settings as the op right before it is merged into that op instead.
 * The first `locked` ops are already on their way to the server and are never touched.
 * Only the op immediately before is merged, so the order of different changes is kept.
 */
export function enqueueOp(pending: Op[], op: Op, locked = 0): Op[] {
  const last = pending[pending.length - 1]
  if (pending.length <= locked || !last || last.type !== op.type) return [...pending, op]
  let merged: Op | null = null
  if (op.type === 'updateTask' && last.type === 'updateTask' && last.args.id === op.args.id)
    merged = { type: 'updateTask', args: { id: op.args.id, patch: { ...last.args.patch, ...op.args.patch } } }
  else if (op.type === 'updateNote' && last.type === 'updateNote' && last.args.id === op.args.id)
    merged = { type: 'updateNote', args: { id: op.args.id, now: op.args.now, patch: { ...last.args.patch, ...op.args.patch } } }
  else if (op.type === 'updateProject' && last.type === 'updateProject' && last.args.id === op.args.id)
    merged = { type: 'updateProject', args: { id: op.args.id, patch: { ...last.args.patch, ...op.args.patch } } }
  else if (op.type === 'updateSettings' && last.type === 'updateSettings')
    merged = { type: 'updateSettings', args: { patch: { ...last.args.patch, ...op.args.patch } } }
  else if (op.type === 'saveShutdown' && last.type === 'saveShutdown' && last.args.day === op.args.day) merged = op
  else if (op.type === 'saveReview' && last.type === 'saveReview' && last.args.week === op.args.week) merged = op
  else if (op.type === 'editStep' && last.type === 'editStep' && last.args.taskId === op.args.taskId && last.args.stepId === op.args.stepId) merged = op
  return merged ? [...pending.slice(0, -1), merged] : [...pending, op]
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object'

/** One task from anywhere (a backup, an old version, an undo) with every field the views rely on. */
export function normalizeTask(t: Task, now = Date.now()): Task {
  const str = (v: unknown, dflt = '') => (typeof v === 'string' ? v : dflt)
  const num = (v: unknown, dflt = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : dflt)
  return newTask(t.id, num(t.createdAt, now), {
    ...t,
    title: str(t.title),
    notes: str(t.notes),
    status: STATUSES.includes(t.status) ? t.status : 'next',
    energy: ENERGIES.includes(t.energy as Energy) ? t.energy : null,
    steps: Array.isArray(t.steps) ? t.steps.filter((x) => isObj(x) && typeof x.id === 'string' && typeof x.text === 'string').map((x) => ({ id: x.id, text: x.text, done: !!x.done })) : [],
    leftOff: str(t.leftOff),
    source: isObj(t.source) && typeof t.source.app === 'string' && typeof t.source.id === 'string'
      ? { app: t.source.app, id: t.source.id, ...(typeof t.source.link === 'string' ? { link: t.source.link } : {}) }
      : null,
    spent: num(t.spent),
    rolledOver: num(t.rolledOver),
    carriedFrom: typeof t.carriedFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.carriedFrom) ? t.carriedFrom : null,
    repeat: safeRepeat(t.repeat),
    order: num(t.order, -num(t.createdAt, now)),
    waitingOn: str(t.waitingOn),
    followUp: typeof t.followUp === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.followUp) ? t.followUp : null,
    snoozedUntil: typeof t.snoozedUntil === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.snoozedUntil) ? t.snoozedUntil : null,
  })
}

/** Accept anything shaped like ADHDial data (an export file, an old version) and fill the gaps. */
export function normalize(input: unknown): Data {
  const d = (input ?? {}) as Partial<Data>
  if (!Array.isArray(d.tasks) || !Array.isArray(d.projects) || !Array.isArray(d.notes)) throw new Error('Not ADHDial data')
  const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object'
  const str = (v: unknown, dflt = '') => (typeof v === 'string' ? v : dflt)
  const num = (v: unknown, dflt = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : dflt)
  const now = Date.now()
  // Records missing the fields views rely on are dropped rather than crashing a screen later.
  const tasks = d.tasks.filter((t): t is Task => obj(t) && typeof t.id === 'string' && typeof t.title === 'string').map((t) => normalizeTask(t, now))
  const cleanProject = (p: Project): Project => ({ id: p.id, name: p.name, emoji: str(p.emoji, '✨'), color: str(p.color, PALETTE[0]), why: str(p.why), archived: !!p.archived, createdAt: num(p.createdAt, now) })
  const projects = d.projects.filter((p): p is Project => obj(p) && typeof p.id === 'string' && typeof p.name === 'string').map(cleanProject)
  const cleanNote = (n: Note): Note => ({ id: n.id, title: str(n.title), body: str(n.body), pinned: !!n.pinned, createdAt: num(n.createdAt, now), updatedAt: num(n.updatedAt, now) })
  const notes = d.notes.filter((n): n is Note => obj(n) && typeof n.id === 'string').map(cleanNote)
  // Recently let go: anything without a let-go time (or that's also live) is left out.
  const tr = obj(d.trash) ? (d.trash as Partial<Trash>) : {}
  const when = (x: { deletedAt?: unknown }) => num(x.deletedAt, -1)
  // Ids are only unique within a kind.
  const [liveTasks, liveNotes, liveProjects] = [tasks, notes, projects].map((list) => new Set(list.map((x) => x.id)))
  const trash: Trash = {
    tasks: (Array.isArray(tr.tasks) ? tr.tasks : [])
      .filter((t): t is Trashed<Task> => obj(t) && typeof t.id === 'string' && typeof t.title === 'string' && when(t) >= 0 && !liveTasks.has(t.id))
      .map((t) => ({ ...normalizeTask(t, now), deletedAt: when(t) })),
    notes: (Array.isArray(tr.notes) ? tr.notes : [])
      .filter((n): n is Trashed<Note> => obj(n) && typeof n.id === 'string' && when(n) >= 0 && !liveNotes.has(n.id))
      .map((n) => ({ ...cleanNote(n), deletedAt: when(n) })),
    projects: (Array.isArray(tr.projects) ? tr.projects : [])
      .filter((p): p is Trash['projects'][number] => obj(p) && typeof p.id === 'string' && typeof p.name === 'string' && when(p) >= 0 && !liveProjects.has(p.id))
      .map((p) => ({ ...cleanProject(p), taskIds: (Array.isArray(p.taskIds) ? p.taskIds : []).filter((x) => typeof x === 'string'), deletedAt: when(p) })),
  }
  const settings = cleanSettings({ ...defaultSettings, ...(obj(d.settings) ? d.settings : {}) })
  return {
    tasks,
    projects,
    notes,
    checkIns: obj(d.checkIns) ? d.checkIns : {},
    focusLog: Array.isArray(d.focusLog) ? d.focusLog.filter((f) => obj(f) && typeof f.id === 'string') : [],
    shutdowns: obj(d.shutdowns) ? d.shutdowns : {},
    settings,
    onboarded: d.onboarded ?? true,
    hiddenExternal: Array.isArray(d.hiddenExternal) ? d.hiddenExternal.filter((k) => typeof k === 'string').slice(-HIDDEN_EXTERNAL_MAX) : [],
    reviews: obj(d.reviews) ? Object.fromEntries(Object.entries(d.reviews).filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'string')) : {},
    trash,
    focus: cleanFocus(d.focus),
  }
}

/** A focus timer from anywhere (a backup, a client), or the idle one. */
export function cleanFocus(x: unknown): FocusTimer {
  if (!x || typeof x !== 'object') return idleFocus
  const f = x as Record<string, unknown>
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const s = (v: unknown) => (typeof v === 'string' && v ? v : null)
  const phase: FocusPhase = f.phase === 'focus' || f.phase === 'break' ? f.phase : 'idle'
  const endsAt = n(f.endsAt)
  const pausedLeft = n(f.pausedLeft)
  // Running means either an end time or time left while paused.
  if (phase !== 'idle' && endsAt == null && pausedLeft == null) return { ...idleFocus, taskId: s(f.taskId), ended: cleanEnded(f.ended) }
  return {
    phase,
    taskId: s(f.taskId),
    blockId: s(f.blockId),
    endsAt: phase === 'idle' ? null : endsAt,
    pausedLeft: phase === 'idle' || endsAt != null ? null : pausedLeft,
    total: phase === 'idle' ? 0 : Math.max(0, n(f.total) ?? 0),
    runStart: n(f.runStart),
    lastFocusAt: n(f.lastFocusAt),
    ended: cleanEnded(f.ended),
  }
}

function cleanEnded(x: unknown): FocusTimer['ended'] {
  const e = x as { phase?: unknown; at?: unknown } | null
  return e && (e.phase === 'focus' || e.phase === 'break') && typeof e.at === 'number' && Number.isFinite(e.at) ? { phase: e.phase, at: e.at } : null
}

/** Her own order: lower `order` first, then newest. Use it for any list she can rearrange. */
export const byOrder = (a: Task, b: Task) => a.order - b.order || b.createdAt - a.createdAt

/* ───────────── queries shared by UI + MCP ───────────── */

/** Snoozed and its day hasn't come yet: kept out of every list. */
export const isSnoozed = (t: Task, today: string) => !!t.snoozedUntil && t.snoozedUntil > today && t.status !== 'done'

export type UpcomingKind = 'planned' | 'due' | 'followUp' | 'repeat'
export interface UpcomingItem {
  task: Task
  kind: UpcomingKind
  /** A later round of a repeating task, worked out from its rule (no task exists for it yet) */
  projected?: boolean
}
export interface UpcomingDay {
  day: string
  items: UpcomingItem[]
}

/**
 * What's coming over the next `days` days (tomorrow onwards), day by day: tasks planned or
 * snoozed until then, real deadlines, waiting tasks to check back on, and later rounds of
 * repeating tasks. A task shows once a day, under its most pressing reason. Empty days are left out.
 */
export function upcoming(d: Pick<Data, 'tasks'>, today: string, days = 14): UpcomingDay[] {
  const last = addDays(today, days)
  const inRange = (k: string | null): k is string => !!k && k > today && k <= last
  const byDay = new Map<string, UpcomingItem[]>()
  const put = (day: string, item: UpcomingItem) => {
    const list = byDay.get(day) ?? []
    if (!list.some((x) => x.task.id === item.task.id)) byDay.set(day, [...list, item])
  }
  const open = d.tasks.filter((t) => t.status !== 'done')
  // Most pressing first, so a task due and planned on the same day reads as "due".
  for (const t of open) if (inRange(t.due)) put(t.due, { task: t, kind: 'due' })
  for (const t of open) if (t.status === 'waiting' && inRange(t.followUp)) put(t.followUp, { task: t, kind: 'followUp' })
  for (const t of open) if (t.status !== 'waiting' && inRange(t.plannedFor)) put(t.plannedFor, { task: t, kind: t.repeat ? 'repeat' : 'planned' })
  // Later rounds of a repeating task, as long as they follow a schedule (not "after I finish").
  for (const t of open) {
    const r = safeRepeat(t.repeat)
    const anchor = t.due ?? t.plannedFor
    if (!r || r.from === 'done' || !anchor) continue
    let k = anchor
    for (let i = 0; i < 60; i++) {
      k = nextOccurrence(r, k, k)
      if (k > last) break
      if (k > today) put(k, { task: t, kind: 'repeat', projected: true })
    }
  }
  const rank: Record<UpcomingKind, number> = { due: 0, followUp: 1, planned: 2, repeat: 2 }
  const inOrder = (a: UpcomingItem, b: UpcomingItem) => rank[a.kind] - rank[b.kind] || Number(!!a.projected) - Number(!!b.projected) || byOrder(a.task, b.task)
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, items]) => ({ day, items: items.sort(inOrder) }))
}

/** "What should I do right now?" — Big 3 first, then energy match, then short tasks on low days. */
export function suggestTasks(d: Data, today: string, energy: Energy | null, minutes?: number): Task[] {
  // Waiting tasks are someone else's move, and snoozed ones asked to wait, so neither is suggested.
  const open = d.tasks.filter((t) => (t.status === 'next' || t.status === 'doing') && !isSnoozed(t, today))
  const fits = (t: Task) => minutes == null || t.estimate == null || t.estimate - t.spent <= minutes
  const score = (t: Task) =>
    (t.plannedFor === today ? 4 : 0) +
    (t.big ? 3 : 0) +
    (t.status === 'doing' ? 2 : 0) +
    (energy && t.energy === energy ? 2 : 0) +
    (energy === 'low' && (t.estimate ?? 99) <= 15 ? 1 : 0) +
    (t.due && t.due <= addDays(today, 1) ? 3 : 0) -
    (energy === 'low' && t.energy === 'high' ? 3 : 0)
  return open.filter(fits).sort((a, b) => score(b) - score(a))
}

/**
 * The few tasks "Pick for me" chooses between: the best-ranked of today's plan, or of Up next
 * when nothing is planned for today. Same ranking as the assistant's suggest_next.
 */
export function pickPool(d: Data, today: string, energy: Energy | null, size = 3): Task[] {
  const ranked = suggestTasks(d, today, energy)
  const planned = ranked.filter((t) => t.plannedFor === today)
  return (planned.length ? planned : ranked).slice(0, size)
}
