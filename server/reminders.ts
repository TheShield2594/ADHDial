import { inQuietHours, isSnoozed, logicalDay, safeTimeZone, type Data } from '../shared/model.ts'

/** One push notification. `key` is unique per person and occasion, so it's only ever sent once. */
export interface Reminder {
  key: string
  title: string
  body: string
  /** Same tag = replaces, so the app's own notification and the push never double up */
  tag: string
  /** Where tapping it goes */
  hash: string
}

/** A timer that ended longer ago than this (the server was down, say) is no news any more. */
const STALE_MS = 10 * 60_000

const short = (t: string) => (t.length > 60 ? `${t.slice(0, 58)}…` : t)

/**
 * What to send this person right now. Pure, so it can be tested: the scheduler calls it every
 * half minute and sends whatever it returns that hasn't been sent before.
 *
 * Wording stays quiet and shame-free: an offer, never a scold. Scheduled reminders respect the
 * do-not-disturb window; a timer she started herself always says it's done.
 */
export function dueReminders(d: Data, now: Date): Reminder[] {
  const s = d.settings
  const out: Reminder[] = []
  const t = now.getTime()

  // A phase that has run out: still running on the server's copy, or already finished by a device.
  const f = d.focus
  const ended =
    f && f.phase !== 'idle' && f.endsAt != null && f.endsAt <= t ? { phase: f.phase, at: f.endsAt } : f?.phase === 'idle' && f.ended ? f.ended : null
  if (s.remindFocus && ended && ended.at <= t && t - ended.at < STALE_MS) {
    const task = f.taskId ? d.tasks.find((x) => x.id === f.taskId) : undefined
    out.push(
      ended.phase === 'focus'
        ? {
            key: `focus:${ended.at}`,
            title: 'Focus block done 🎉',
            body: task ? `You gave “${short(task.title)}” your attention. Come back when you’re ready.` : 'Come back to ADHDial when you’re ready.',
            tag: 'adhdial-focus',
            hash: '#/focus',
          }
        : { key: `focus:${ended.at}`, title: 'Break’s over', body: 'Ready to dial back in?', tag: 'adhdial-focus', hash: '#/focus' },
    )
  }

  const tz = safeTimeZone(s.timezone)
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now)) % 24
  if (inQuietHours(hour, s.quietFrom, s.quietTo)) return out
  const today = logicalDay(now, tz, s.dayStartsAt)

  if (s.remindDueAt === hour) {
    const due = d.tasks.filter((x) => x.status !== 'done' && x.due === today && !isSnoozed(x, today))
    if (due.length)
      out.push({
        key: `due:${today}`,
        title: due.length === 1 ? 'Due today' : `${due.length} things are due today`,
        body: due.length === 1 ? `“${short(due[0].title)}”` : `“${short(due[0].title)}” and ${due.length - 1} more. One at a time.`,
        tag: 'adhdial-due',
        hash: '#/today',
      })
  }

  // Picked counts, done or not: finishing all three is no reason to be asked to pick again.
  if (s.remindBigAt === hour && !d.tasks.some((x) => x.plannedFor === today && x.big))
    out.push({ key: `big:${today}`, title: 'Ready to pick today’s three?', body: 'A minute now makes the rest of the day lighter.', tag: 'adhdial-big', hash: '#/today' })

  if (s.remindWindDownAt === hour && !d.shutdowns[today])
    out.push({
      key: `wind:${today}`,
      title: 'Ready to wind down?',
      body: 'A few minutes to close the day: what got done, and one thing for tomorrow.',
      tag: 'adhdial-wind',
      hash: '#/winddown',
    })

  return out
}
