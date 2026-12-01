/**
 * The day drawn, not listed: calendar events are fixed blocks, and today's tasks are slotted into
 * the free gaps in her own order, by what's left of their estimates. Pure, so it can be tested.
 */

export interface TimelineTask {
  id: string
  title: string
  estimate: number | null
  spent: number
}

export interface TimelineEvent {
  id: string
  title: string
  start: string
  end: string
  allDay: boolean
}

export interface Placed<T> {
  task: T
  start: number
  end: number
  /** No estimate, so its length is a guess */
  guessed: boolean
  /** Already on the calendar as a time block from ADHDial */
  blocked: boolean
}

export interface Busy {
  id: string
  title: string
  start: number
  end: number
}

/** Tasks without an estimate get this long, shown as a guess. */
export const UNTIMED_MINUTES = 15
const MIN = 60_000

/** Time blocks made from ADHDial are titled "🎯 <task title>". */
export const blockTitle = (title: string) => `🎯 ${title}`

/**
 * End of her planned day: `endsAt` o'clock on the day `now` belongs to. Before her day-start hour
 * it's still the night before, so that day's end has already passed.
 */
export function dayEnd(now: number, endsAt: number, startsAt: number): number {
  const d = new Date(now)
  if (d.getHours() < startsAt) d.setDate(d.getDate() - 1)
  d.setHours(endsAt, 0, 0, 0)
  return d.getTime()
}

export function planTimeline<T extends TimelineTask>(
  tasks: T[],
  events: TimelineEvent[],
  now: number,
  end: number,
): { slots: Placed<T>[]; busy: Busy[]; overflow: T[] } {
  const start = Math.ceil(now / (5 * MIN)) * 5 * MIN
  const timed = events
    .filter((e) => !e.allDay)
    .map((e) => ({ id: e.id, title: e.title, start: +new Date(e.start), end: +new Date(e.end) }))
    .filter((e) => Number.isFinite(e.start) && Number.isFinite(e.end) && e.end > now && e.start < end)
    .sort((a, b) => a.start - b.start)

  // A task with a time block already on the calendar sits in that block.
  const slots: Placed<T>[] = []
  const blockedIds = new Set<string>()
  const busy: Busy[] = []
  for (const e of timed) {
    const t = tasks.find((x) => !blockedIds.has(x.id) && blockTitle(x.title) === e.title)
    if (t) {
      blockedIds.add(t.id)
      slots.push({ task: t, start: e.start, end: e.end, guessed: false, blocked: true })
    } else busy.push(e)
  }

  const taken = [...timed].map((e) => ({ start: Math.max(e.start, now), end: e.end }))
  const overflow: T[] = []
  let cursor = start
  for (const t of tasks) {
    if (blockedIds.has(t.id)) continue
    const guessed = t.estimate == null
    const len = (guessed ? UNTIMED_MINUTES : Math.max(5, t.estimate! - t.spent)) * MIN
    let s = cursor
    // Jump past anything it would overlap, until it fits in a gap.
    for (let moved = true; moved; ) {
      moved = false
      for (const b of taken)
        if (b.start < s + len && b.end > s) {
          s = b.end
          moved = true
        }
    }
    if (s + len > end) {
      overflow.push(t)
      continue
    }
    slots.push({ task: t, start: s, end: s + len, guessed, blocked: false })
    taken.push({ start: s, end: s + len })
    cursor = s + len
  }
  slots.sort((a, b) => a.start - b.start)
  return { slots, busy, overflow }
}
