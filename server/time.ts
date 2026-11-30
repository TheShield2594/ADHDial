/** Offset (ms) of `timeZone` from UTC at instant `d`. */
function offset(d: Date, timeZone: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
      .formatToParts(d)
      .map((x) => [x.type, Number(x.value)]),
  )
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(d.getTime() / 1000) * 1000
}

/** The UTC instant of a wall-clock time in `timeZone`. */
export function zoned(day: string, time: string, timeZone: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, hh, mm || 0)
  let t = guess - offset(new Date(guess), timeZone)
  t = guess - offset(new Date(t), timeZone) // second pass handles DST edges
  return new Date(t)
}

export function dayRange(day: string, timeZone: string, days = 1): [Date, Date] {
  const start = zoned(day, '00:00', timeZone)
  const [y, m, d] = day.split('-').map(Number)
  const endDay = new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
  return [start, zoned(endDay, '00:00', timeZone)]
}

export function fmtTime(iso: string, timeZone: string) {
  return new Date(iso).toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
}
