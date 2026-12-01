import { Composio } from '@composio/core'

/**
 * Composio bridge: lets ADHDial read and write Google Calendar (and gives you a hosted
 * Composio MCP URL for 1000+ other apps) without ADHDial ever holding OAuth tokens itself.
 *
 * Tool argument names can differ between Composio toolkit versions, so we read each tool's
 * input schema at runtime and fill in whichever of the known names it actually accepts.
 */

const CAL = 'googlecalendar'
const LIST = 'GOOGLECALENDAR_EVENTS_LIST'
const CREATE = 'GOOGLECALENDAR_CREATE_EVENT'

export interface CalEvent {
  id: string
  title: string
  start: string // ISO
  end: string // ISO
  allDay: boolean
  location?: string
  link?: string
}

type Schema = { properties?: Record<string, unknown> }

/** One Composio client + caches shared by every account. */
export class ComposioHub {
  readonly c: Composio | null
  readonly schemas = new Map<string, Set<string>>()
  private bridges = new Map<string, CalendarBridge>()

  constructor(
    apiKey: string | undefined,
    private prefix = 'adhdial',
  ) {
    this.c = apiKey ? new Composio({ apiKey, allowTracking: false }) : null
  }

  get configured() {
    return !!this.c
  }

  /** Each ADHDial account is its own Composio user, so calendars never mix. */
  forUser(userId: string): CalendarBridge {
    let b = this.bridges.get(userId)
    if (!b) this.bridges.set(userId, (b = new CalendarBridge(this, `${this.prefix}-${userId}`)))
    return b
  }
}

export class CalendarBridge {
  private c: Composio | null
  private schemas: Map<string, Set<string>>
  private cache = new Map<string, { at: number; events: CalEvent[] }>()
  private mcpSession: { url: string; headers: Record<string, string> } | null = null

  constructor(
    hub: ComposioHub,
    private userId: string,
  ) {
    this.c = hub.c
    this.schemas = hub.schemas
  }

  get configured() {
    return !!this.c
  }

  private need(): Composio {
    if (!this.c) throw new Error('Composio is not configured (set COMPOSIO_API_KEY on the server).')
    return this.c
  }

  async status(): Promise<{ configured: boolean; calendarConnected: boolean }> {
    if (!this.c) return { configured: false, calendarConnected: false }
    const res = await this.c.connectedAccounts.list({ userIds: [this.userId], toolkitSlugs: [CAL] })
    const items = (res as { items?: { status?: string }[] }).items ?? []
    return { configured: true, calendarConnected: items.some((i) => i.status === 'ACTIVE') }
  }

  /** Returns a URL the user opens once to grant Google Calendar access. */
  async connectCalendar(): Promise<string> {
    const req = await this.need().toolkits.authorize(this.userId, CAL)
    if (!req.redirectUrl) throw new Error('Composio did not return a sign-in link.')
    return req.redirectUrl
  }

  /** Hosted Composio MCP endpoint for this user — paste it into Grok next to ADHDial's. */
  async mcpEndpoint() {
    if (!this.mcpSession) {
      const session = await this.need().create(this.userId, { mcp: true })
      this.mcpSession = { url: session.mcp.url, headers: (session.mcp.headers ?? {}) as Record<string, string> }
    }
    return this.mcpSession
  }

  private async params(slug: string): Promise<Set<string>> {
    let s = this.schemas.get(slug)
    if (!s) {
      const tool = await this.need().tools.getRawComposioToolBySlug(slug)
      const schema = (tool as { inputParameters?: Schema }).inputParameters ?? {}
      s = new Set(Object.keys(schema.properties ?? {}))
      this.schemas.set(slug, s)
    }
    return s
  }

  /** Map {candidateNames: value} onto whatever names the tool accepts. */
  private fit(accepted: Set<string>, wanted: [string[], unknown][]) {
    const args: Record<string, unknown> = {}
    for (const [names, value] of wanted) {
      if (value === undefined) continue
      const hit = names.find((n) => accepted.has(n))
      if (hit) args[hit] = value
    }
    return args
  }

  private async run(slug: string, args: Record<string, unknown>) {
    const res = await this.need().tools.execute(slug, { userId: this.userId, arguments: args, dangerouslySkipVersionCheck: true })
    if (!res.successful) throw new Error(`${slug} failed: ${res.error ?? 'unknown error'}`)
    return res.data
  }

  /** Events overlapping [timeMin, timeMax). `timeZone` is the user's, used for all-day dates. */
  async events(timeMin: Date, timeMax: Date, timeZone: string): Promise<CalEvent[]> {
    const key = `${timeMin.toISOString()}|${timeMax.toISOString()}|${timeZone}`
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < 120_000) return hit.events
    const p = await this.params(LIST)
    const base = this.fit(p, [
      [['calendarId', 'calendar_id'], 'primary'],
      [['timeMin', 'time_min'], timeMin.toISOString()],
      [['timeMax', 'time_max'], timeMax.toISOString()],
      [['singleEvents', 'single_events'], true],
      [['orderBy', 'order_by'], 'startTime'],
      [['maxResults', 'max_results'], 100],
    ])
    // Follow page tokens so a busy calendar isn't silently truncated (capped to stay polite).
    const pages: unknown[] = []
    let token: string | undefined
    for (let i = 0; i < 10; i++) {
      const data = await this.run(LIST, { ...base, ...(token ? this.fit(p, [[['pageToken', 'page_token'], token]]) : {}) })
      pages.push(data)
      token = findString(data, 'nextPageToken')
      if (!token || !(p.has('pageToken') || p.has('page_token'))) break
    }
    // All-day events are plain dates: compare them as dates in the user's zone, not as instants.
    const startDay = dayKeyIn(timeMin, timeZone)
    const endDay = dayKeyIn(timeMax, timeZone) // exclusive
    const events = normalizeEvents(pages)
      .filter((e) =>
        e.allDay ? e.start.slice(0, 10) < endDay && e.end.slice(0, 10) > startDay : Date.parse(e.end) > timeMin.getTime() && Date.parse(e.start) < timeMax.getTime(),
      )
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || Date.parse(a.start) - Date.parse(b.start))
    this.cache.set(key, { at: Date.now(), events })
    return events
  }

  async createEvent(e: { title: string; start: Date; minutes: number; description?: string; timezone: string }) {
    const p = await this.params(CREATE)
    const end = new Date(e.start.getTime() + e.minutes * 60_000)
    // Composio's Google Calendar create tool documents start_datetime as a *naive* local time
    // interpreted in `timezone` (offsets not allowed), so when it takes a timezone we send
    // wall-clock + zone; otherwise a full offset-bearing ISO timestamp.
    const local = wallClock(e.start, e.timezone)
    const data = await this.run(
      CREATE,
      this.fit(p, [
        [['calendar_id', 'calendarId'], 'primary'],
        [['summary', 'title'], e.title],
        [['description'], e.description],
        [['start_datetime', 'start_time', 'startDateTime'], p.has('timezone') ? local : e.start.toISOString()],
        [['end_datetime', 'end_time', 'endDateTime'], p.has('event_duration_minutes') ? undefined : end.toISOString()],
        [['event_duration_hour'], Math.floor(e.minutes / 60)],
        [['event_duration_minutes'], e.minutes % 60],
        [['timezone', 'time_zone', 'timeZone'], e.timezone],
      ]),
    )
    this.cache.clear()
    return data
  }
}

const dayKeyIn = (d: Date, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)

/** First string value under `key`, anywhere in a nested response. */
function findString(v: unknown, key: string, depth = 0): string | undefined {
  if (!v || typeof v !== 'object' || depth > 6) return undefined
  const o = v as Record<string, unknown>
  if (typeof o[key] === 'string' && o[key]) return o[key] as string
  for (const x of Object.values(o)) {
    const hit = findString(x, key, depth + 1)
    if (hit) return hit
  }
  return undefined
}

/** "2026-12-01T14:30:00" in the given zone. */
function wallClock(d: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`
}

/** Composio responses vary in nesting; find the Google event objects wherever they are. */
export function normalizeEvents(data: unknown): CalEvent[] {
  const out: CalEvent[] = []
  const seen = new Set<string>()
  const visit = (v: unknown, depth: number) => {
    if (depth > 6 || !v || typeof v !== 'object') return
    if (Array.isArray(v)) return v.forEach((x) => visit(x, depth + 1))
    const o = v as Record<string, unknown>
    const start = o.start as Record<string, string> | undefined
    const end = o.end as Record<string, string> | undefined
    if (start && typeof start === 'object' && (start.dateTime || start.date) && o.status !== 'cancelled') {
      const id = String(o.id ?? `${o.summary}-${start.dateTime ?? start.date}`)
      if (!seen.has(id)) {
        seen.add(id)
        const allDay = !start.dateTime
        out.push({
          id,
          title: String(o.summary ?? '(no title)'),
          start: allDay ? `${start.date}T00:00:00` : start.dateTime,
          end: allDay ? `${end?.date ?? start.date}T00:00:00` : (end?.dateTime ?? start.dateTime),
          allDay,
          location: o.location ? String(o.location) : undefined,
          link: o.htmlLink ? String(o.htmlLink) : undefined,
        })
      }
      return
    }
    Object.values(o).forEach((x) => visit(x, depth + 1))
  }
  visit(data, 0)
  return out
}
