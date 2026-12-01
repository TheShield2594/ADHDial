import { Composio } from '@composio/core'
import type { ExternalItem } from '../shared/model.ts'

/**
 * Composio bridge: lets ADHDial read calendars, flagged mail and open tasks from the apps a
 * person already uses (and gives them a hosted Composio MCP URL for 1000+ more) without
 * ADHDial ever holding OAuth tokens itself.
 *
 * Tool argument names can differ between Composio toolkit versions, so we read each tool's
 * input schema at runtime and fill in whichever of the known names it actually accepts.
 * Responses vary in nesting too, so every normalizer below finds its objects wherever they are.
 */

export type AppKind = 'calendar' | 'mail' | 'tasks'

export interface AppInfo {
  slug: string
  name: string
  /** What ADHDial itself pulls in. Empty = only the assistant uses it (via the Composio MCP). */
  pulls: AppKind[]
  blurb: string
}

/**
 * The apps offered in Settings → Connections. Deliberately short: a wall of logos is its own
 * kind of overwhelm. Anything else in Composio's catalogue still works through the MCP URL.
 */
export const APPS: AppInfo[] = [
  { slug: 'googlecalendar', name: 'Google Calendar', pulls: ['calendar'], blurb: 'Your day’s events, and time blocks for tasks' },
  { slug: 'outlook', name: 'Outlook', pulls: ['calendar', 'mail', 'tasks'], blurb: 'Calendar, flagged mail, and Microsoft To Do tasks kept in sync' },
  { slug: 'gmail', name: 'Gmail', pulls: ['mail'], blurb: 'Starred mail that’s waiting on you' },
  { slug: 'todoist', name: 'Todoist', pulls: ['tasks'], blurb: 'Tasks come in on their own; done here is done there' },
  { slug: 'googletasks', name: 'Google Tasks', pulls: ['tasks'], blurb: 'Tasks come in on their own; done here is done there' },
  { slug: 'notion', name: 'Notion', pulls: [], blurb: 'For your assistant' },
  { slug: 'slack', name: 'Slack', pulls: [], blurb: 'For your assistant' },
  { slug: 'trello', name: 'Trello', pulls: [], blurb: 'For your assistant' },
  { slug: 'asana', name: 'Asana', pulls: [], blurb: 'For your assistant' },
  { slug: 'linear', name: 'Linear', pulls: [], blurb: 'For your assistant' },
  { slug: 'clickup', name: 'ClickUp', pulls: [], blurb: 'For your assistant' },
  { slug: 'monday', name: 'monday.com', pulls: [], blurb: 'For your assistant' },
]
const APP = new Map(APPS.map((a) => [a.slug, a]))
export const isApp = (slug: string) => APP.has(slug)

const GCAL = 'googlecalendar'
const LIST = 'GOOGLECALENDAR_EVENTS_LIST'
const CREATE = 'GOOGLECALENDAR_CREATE_EVENT'
const OUTLOOK_VIEW = 'OUTLOOK_GET_CALENDAR_VIEW'
const OUTLOOK_MAIL = 'OUTLOOK_LIST_MESSAGES'
const OUTLOOK_LISTS = 'OUTLOOK_LIST_TO_DO_LISTS'
const OUTLOOK_TODOS = 'OUTLOOK_LIST_TODO_TASKS'
const GMAIL_FETCH = 'GMAIL_FETCH_EMAILS'
const TODOIST_TASKS = 'TODOIST_GET_ALL_TASKS'
const GTASKS_ALL = 'GOOGLETASKS_LIST_ALL_TASKS'
const TODOIST_CLOSE = 'TODOIST_CLOSE_TASK'
const GTASKS_PATCH = 'GOOGLETASKS_PATCH_TASK'
const OUTLOOK_TODO_UPDATE = 'OUTLOOK_UPDATE_TODO_TASK'

/** Sources of tasks that sync, by the `app` their items carry. Microsoft To Do rides on the Outlook connection. */
export const TASK_APPS: Record<string, string> = { todoist: 'todoist', googletasks: 'googletasks', mstodo: 'outlook' }

/** Every open task one app currently holds. `complete` is false if the listing may have been cut short. */
export interface TaskListing {
  app: string
  complete: boolean
  items: ExternalItem[]
}

/** Few enough to read at a glance; the point is a nudge, not a second inbox. */
const PER_SOURCE = 15

export interface CalEvent {
  id: string
  title: string
  start: string // ISO
  end: string // ISO
  allDay: boolean
  location?: string
  link?: string
}

export interface AppStatus extends AppInfo {
  connected: boolean
}

type Schema = { properties?: Record<string, unknown> }
type Rec = Record<string, unknown>

/** Composio has several key types; only a project key works here. Say so plainly. */
export function keyProblem(apiKey: string | undefined): string | null {
  const k = apiKey?.trim() ?? ''
  if (!k || k.startsWith('ak_')) return null
  if (k.startsWith('ck_')) return 'COMPOSIO_API_KEY is a consumer key (ck_…). ADHDial needs a project API key (ak_…) from the Composio developer platform: dashboard.composio.dev → Open Platform → your project → Settings → API Keys.'
  if (k.startsWith('uak_')) return 'COMPOSIO_API_KEY is a user key (uak_…). ADHDial needs a project API key (ak_…) from dashboard.composio.dev → Open Platform → your project → Settings → API Keys.'
  return null
}

/** One Composio client + caches shared by every account. */
export class ComposioHub {
  readonly c: Composio | null
  readonly schemas = new Map<string, Set<string>>()
  readonly keyProblem: string | null
  private bridges = new Map<string, AppBridge>()

  constructor(
    apiKey: string | undefined,
    private prefix = 'adhdial',
  ) {
    const key = apiKey?.trim()
    this.keyProblem = keyProblem(key)
    this.c = key ? new Composio({ apiKey: key, allowTracking: false }) : null
  }

  get configured() {
    return !!this.c
  }

  /** Each ADHDial account is its own Composio user, so calendars and mail never mix. */
  forUser(userId: string): AppBridge {
    let b = this.bridges.get(userId)
    if (!b) this.bridges.set(userId, (b = new AppBridge(this, `${this.prefix}-${userId}`)))
    return b
  }
}

export class AppBridge {
  private c: Composio | null
  private schemas: Map<string, Set<string>>
  private keyProblem: string | null
  private cache = new Map<string, { at: number; events: CalEvent[] }>()
  private itemCache: { at: number; value: { items: ExternalItem[]; errors: { app: string; message: string }[] } } | null = null
  private accounts: { at: number; bySlug: Map<string, string[]> } | null = null
  private mcpSession: { url: string; headers: Record<string, string> } | null = null

  constructor(
    hub: ComposioHub,
    private userId: string,
  ) {
    this.c = hub.c
    this.schemas = hub.schemas
    this.keyProblem = hub.keyProblem
  }

  get configured() {
    return !!this.c
  }

  private need(): Composio {
    if (!this.c) throw new Error('Composio is not configured (set COMPOSIO_API_KEY on the server).')
    if (this.keyProblem) throw new Error(this.keyProblem)
    return this.c
  }

  /** Active connected-account ids per toolkit, cached briefly so every screen doesn't re-ask. */
  private async connected(fresh = false): Promise<Map<string, string[]>> {
    if (!fresh && this.accounts && Date.now() - this.accounts.at < 60_000) return this.accounts.bySlug
    const res = await this.need().connectedAccounts.list({ userIds: [this.userId], statuses: ['ACTIVE'] })
    const bySlug = new Map<string, string[]>()
    for (const i of (res as { items?: { id?: string; status?: string; toolkit?: { slug?: string } }[] }).items ?? []) {
      const slug = i.toolkit?.slug?.toLowerCase()
      if (!slug || !i.id || (i.status && i.status !== 'ACTIVE')) continue
      bySlug.set(slug, [...(bySlug.get(slug) ?? []), i.id])
    }
    this.accounts = { at: Date.now(), bySlug }
    return bySlug
  }

  async status(): Promise<{ configured: boolean; calendarConnected: boolean; apps: AppStatus[] }> {
    if (!this.c) return { configured: false, calendarConnected: false, apps: [] }
    const on = await this.connected(true)
    return {
      configured: true,
      calendarConnected: on.has(GCAL) || on.has('outlook'),
      apps: APPS.map((a) => ({ ...a, connected: on.has(a.slug) })),
    }
  }

  /** Returns a URL the user opens once to grant access to that app. */
  async connect(slug: string): Promise<string> {
    if (!isApp(slug)) throw new Error('Unknown app.')
    const c = this.need()
    // Composio retired the endpoint `toolkits.authorize` uses for its managed OAuth apps, so we
    // find (or create) the project's auth config for the app and ask for a hosted sign-in link.
    let authConfigId = (await c.authConfigs.list({ toolkit: slug })).items[0]?.id
    if (!authConfigId) authConfigId = (await c.authConfigs.create(slug, { type: 'use_composio_managed_auth', name: `${APP.get(slug)!.name} (ADHDial)` })).id
    const req = await c.connectedAccounts.link(this.userId, authConfigId)
    if (!req.redirectUrl) throw new Error('Composio did not return a sign-in link.')
    this.accounts = null
    return req.redirectUrl
  }

  /** Remove this person's connection to an app (their data in ADHDial stays). */
  async disconnect(slug: string): Promise<void> {
    if (!isApp(slug)) throw new Error('Unknown app.')
    const ids = (await this.connected(true)).get(slug) ?? []
    for (const id of ids) await this.need().connectedAccounts.delete(id)
    this.accounts = null
    this.itemCache = null
    this.cache.clear()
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

  /** Read a tool's schema, fit the arguments to it, run it. */
  private async call(slug: string, wanted: [string[], unknown][]) {
    return this.run(slug, this.fit(await this.params(slug), wanted))
  }

  /**
   * Events overlapping [timeMin, timeMax) from every connected calendar, merged.
   * `timeZone` is the user's, used for all-day dates.
   */
  async events(timeMin: Date, timeMax: Date, timeZone: string): Promise<CalEvent[]> {
    const key = `${timeMin.toISOString()}|${timeMax.toISOString()}|${timeZone}`
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < 120_000) return hit.events
    const on = await this.connected()
    const sources: Promise<CalEvent[]>[] = []
    if (on.has(GCAL)) sources.push(this.googleEvents(timeMin, timeMax))
    if (on.has('outlook')) sources.push(this.outlookEvents(timeMin, timeMax))
    if (!sources.length) throw new Error('No calendar connected yet.')
    const settled = await Promise.allSettled(sources)
    const ok = settled.filter((s): s is PromiseFulfilledResult<CalEvent[]> => s.status === 'fulfilled')
    // One calendar being down shouldn't blank the other; only fail when nothing came back.
    if (!ok.length) throw (settled[0] as PromiseRejectedResult).reason
    // All-day events are plain dates: compare them as dates in the user's zone, not as instants.
    const startDay = dayKeyIn(timeMin, timeZone)
    const endDay = dayKeyIn(timeMax, timeZone) // exclusive
    const events = ok
      .flatMap((s) => s.value)
      .filter((e) =>
        e.allDay ? e.start.slice(0, 10) < endDay && e.end.slice(0, 10) > startDay : Date.parse(e.end) > timeMin.getTime() && Date.parse(e.start) < timeMax.getTime(),
      )
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || Date.parse(a.start) - Date.parse(b.start))
    if (ok.length === settled.length) this.cache.set(key, { at: Date.now(), events })
    return events
  }

  private async googleEvents(timeMin: Date, timeMax: Date): Promise<CalEvent[]> {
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
    return normalizeEvents(pages)
  }

  private async outlookEvents(timeMin: Date, timeMax: Date): Promise<CalEvent[]> {
    // Ask for UTC so the zone-less timestamps Graph returns are unambiguous.
    const data = await this.call(OUTLOOK_VIEW, [
      [['start_datetime', 'startDateTime'], timeMin.toISOString()],
      [['end_datetime', 'endDateTime'], timeMax.toISOString()],
      [['timezone', 'time_zone'], 'UTC'],
      [['top'], 100],
    ])
    return normalizeOutlookEvents(data)
  }

  /** Time blocks go to Google Calendar when it's connected, since that's the tool we know how to write. */
  async createEvent(e: { title: string; start: Date; minutes: number; description?: string; timezone: string }) {
    if (!(await this.connected()).has(GCAL)) throw new Error('Blocking time needs Google Calendar connected (Settings → Connections).')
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

  /**
   * Mail the person starred/flagged themselves — an explicit signal, never the whole unread
   * pile. Offered, not imported. Each source fails on its own.
   */
  async items(): Promise<{ items: ExternalItem[]; errors: { app: string; message: string }[] }> {
    if (this.itemCache && Date.now() - this.itemCache.at < 120_000) return this.itemCache.value
    const on = await this.connected()
    const jobs: [string, () => Promise<ExternalItem[]>][] = []
    if (on.has('gmail')) jobs.push(['gmail', () => this.gmailStarred()])
    if (on.has('outlook')) jobs.push(['outlook', () => this.outlookFlagged()])
    const settled = await Promise.allSettled(jobs.map(([, f]) => f()))
    const items: ExternalItem[] = []
    const errors: { app: string; message: string }[] = []
    settled.forEach((s, i) => {
      if (s.status === 'fulfilled') items.push(...s.value.slice(0, PER_SOURCE))
      else errors.push({ app: jobs[i][0], message: (s.reason as Error)?.message ?? 'failed' })
    })
    const value = { items, errors }
    if (!errors.length) this.itemCache = { at: Date.now(), value }
    return value
  }

  /**
   * Every open task in each connected task app, for syncing. An app that errors is left out
   * entirely, so a hiccup there can never be mistaken for "all its tasks were completed".
   */
  async taskListings(): Promise<TaskListing[]> {
    const on = await this.connected()
    const jobs: (() => Promise<TaskListing>)[] = []
    if (on.has('todoist')) jobs.push(() => this.todoistTasks())
    if (on.has('googletasks')) jobs.push(() => this.googleTasks())
    if (on.has('outlook')) jobs.push(() => this.outlookTodos())
    const settled = await Promise.allSettled(jobs.map((f) => f()))
    return settled.filter((s): s is PromiseFulfilledResult<TaskListing> => s.status === 'fulfilled').map((s) => s.value)
  }

  /** Mark a synced task done (or open again) in the app it came from. False = this app can't do that. */
  async pushStatus(source: { app: string; id: string; list?: string }, to: 'done' | 'open'): Promise<boolean> {
    if (source.app === 'todoist') {
      if (to === 'open') return false // Composio's Todoist toolkit has no reopen tool
      await this.call(TODOIST_CLOSE, [[['task_id', 'id'], source.id]])
    } else if (source.app === 'googletasks') {
      if (!source.list) return false
      await this.call(GTASKS_PATCH, [
        [['tasklist_id', 'tasklist'], source.list],
        [['task_id', 'task'], source.id],
        [['status'], to === 'done' ? 'completed' : 'needsAction'],
      ])
    } else if (source.app === 'mstodo') {
      if (!source.list) return false
      await this.call(OUTLOOK_TODO_UPDATE, [
        [['todo_task_list_id', 'task_list_id'], source.list],
        [['task_id', 'id'], source.id],
        [['status'], to === 'done' ? 'completed' : 'notStarted'],
      ])
    } else return false
    return true
  }

  private async gmailStarred() {
    const data = await this.call(GMAIL_FETCH, [
      [['query', 'q'], 'is:starred'],
      [['max_results', 'maxResults'], PER_SOURCE],
      [['include_payload'], false],
      [['verbose'], false],
    ])
    return normalizeGmail(data)
  }

  private async outlookFlagged() {
    const data = await this.call(OUTLOOK_MAIL, [
      [['folder'], 'allfolders'],
      [['filter'], "flag/flagStatus eq 'flagged'"],
      [['top'], PER_SOURCE],
      [['select'], ['id', 'subject', 'from', 'receivedDateTime', 'webLink', 'flag']],
    ])
    // The server-side filter can be dropped by Graph in some folder modes, so check again here.
    return normalizeOutlookMail(data).filter((m) => m.flagged !== false)
  }

  private async outlookTodos(): Promise<TaskListing> {
    const lists = findObjects(await this.call(OUTLOOK_LISTS, [[['top'], 50]]), (o) => typeof o.id === 'string' && typeof o.displayName === 'string')
    const items: ExternalItem[] = []
    let complete = lists.length < 50
    for (const l of lists) {
      let token: string | undefined
      for (let page = 0; ; page++) {
        const data = await this.call(OUTLOOK_TODOS, [
          [['todo_task_list_id', 'task_list_id', 'list_id'], l.id],
          [['filter'], "status ne 'completed'"],
          [['top'], 100],
          [['page_token'], token],
        ])
        items.push(...normalizeMsTodo(data, String(l.displayName), String(l.id)))
        token = findString(data, 'next_page_token')
        if (!token) break
        if (page >= MAX_PAGES) {
          complete = false
          break
        }
      }
    }
    return { app: 'mstodo', complete, items: dedupe(items) }
  }

  private async todoistTasks(): Promise<TaskListing> {
    const items: ExternalItem[] = []
    let cursor: string | undefined
    let complete = true
    for (let page = 0; ; page++) {
      const data = await this.call(TODOIST_TASKS, [
        [['limit'], 200],
        [['cursor'], cursor],
      ])
      items.push(...normalizeTodoist(data))
      cursor = findString(data, 'next_cursor')
      if (!cursor) break
      if (page >= MAX_PAGES) {
        complete = false
        break
      }
    }
    return { app: 'todoist', complete, items: dedupe(items) }
  }

  private async googleTasks(): Promise<TaskListing> {
    const data = await this.call(GTASKS_ALL, [
      [['showCompleted', 'show_completed'], false],
      [['showHidden', 'show_hidden'], false],
      [['max_tasks_total'], GTASKS_MAX],
    ])
    const items = normalizeGoogleTasks(data)
    // The tool says when it stopped early; hitting the cap exactly is treated the same way.
    const truncated = findObjects(data, (o) => o.truncated === true || o.is_truncated === true).length > 0 || items.length >= GTASKS_MAX
    return { app: 'googletasks', complete: !truncated, items }
  }
}

const MAX_PAGES = 15
const GTASKS_MAX = 1000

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

/** Every object matching `test`, wherever it sits in a nested response (matches aren't searched further). */
export function findObjects(data: unknown, test: (o: Rec) => boolean): Rec[] {
  const out: Rec[] = []
  const visit = (v: unknown, depth: number) => {
    if (depth > 7 || !v || typeof v !== 'object') return
    if (Array.isArray(v)) return v.forEach((x) => visit(x, depth + 1))
    const o = v as Rec
    if (test(o)) return void out.push(o)
    Object.values(o).forEach((x) => visit(x, depth + 1))
  }
  visit(data, 0)
  return out
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const rec = (v: unknown): Rec => (v && typeof v === 'object' ? (v as Rec) : {})
const dateOnly = (v: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(text(v)) ? text(v).slice(0, 10) : null)
const item = (app: string, kind: ExternalItem['kind'], id: string, title: string, extra: Partial<ExternalItem> = {}): ExternalItem => ({
  key: `${app}:${id}`,
  app,
  appName: APP.get(app)?.name ?? app,
  kind,
  id,
  title: title || '(no subject)',
  ...extra,
})
const dedupe = (items: ExternalItem[]) => [...new Map(items.map((i) => [i.key, i])).values()]

/** Microsoft Graph events: zone-less timestamps (we ask for UTC), `subject` for the title. */
export function normalizeOutlookEvents(data: unknown): CalEvent[] {
  const seen = new Set<string>()
  const out: CalEvent[] = []
  for (const o of findObjects(data, (o) => !!text(rec(o.start).dateTime) && !!text(rec(o.end).dateTime))) {
    if (o.isCancelled === true) continue
    const utc = (v: unknown) => {
      const s = text(v)
      return /[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? new Date(s) : new Date(`${s.replace(/(\.\d{3})\d+$/, '$1')}Z`)
    }
    const start = utc(rec(o.start).dateTime)
    const end = utc(rec(o.end).dateTime)
    if (isNaN(start.getTime()) || isNaN(end.getTime())) continue
    const id = `outlook-${text(o.id) || `${text(o.subject)}-${start.toISOString()}`}`
    if (seen.has(id)) continue
    seen.add(id)
    const allDay = o.isAllDay === true
    out.push({
      id,
      title: text(o.subject) || '(no title)',
      // All-day events are midnight-to-midnight in UTC; keep them as plain dates like Google's.
      start: allDay ? `${start.toISOString().slice(0, 10)}T00:00:00` : start.toISOString(),
      end: allDay ? `${end.toISOString().slice(0, 10)}T00:00:00` : end.toISOString(),
      allDay,
      location: text(rec(o.location).displayName) || undefined,
      link: text(o.webLink) || undefined,
    })
  }
  return out
}

export function normalizeGmail(data: unknown): ExternalItem[] {
  return dedupe(
    findObjects(data, (o) => typeof o.messageId === 'string' && ('subject' in o || 'sender' in o || 'threadId' in o)).map((o) => {
      const thread = text(o.threadId) || text(o.messageId)
      // "Ada Lovelace <ada@example.com>" → "Ada Lovelace"
      const sender = text(o.sender).replace(/\s*<[^>]*>\s*$/, '').replace(/^"|"$/g, '')
      return item('gmail', 'mail', thread, text(o.subject), { detail: sender || undefined, link: `https://mail.google.com/mail/#all/${thread}` })
    }),
  )
}

export function normalizeOutlookMail(data: unknown): (ExternalItem & { flagged?: boolean })[] {
  return findObjects(data, (o) => typeof o.id === 'string' && 'subject' in o && ('receivedDateTime' in o || 'from' in o || 'webLink' in o)).map((o) => {
    const from = rec(rec(o.from).emailAddress)
    const flag = text(rec(o.flag).flagStatus)
    return {
      ...item('outlook', 'mail', text(o.id), text(o.subject), { detail: text(from.name) || text(from.address) || undefined, link: text(o.webLink) || undefined }),
      ...(flag ? { flagged: flag === 'flagged' } : {}),
    }
  })
}

export function normalizeMsTodo(data: unknown, list: string, listId?: string): ExternalItem[] {
  return findObjects(data, (o) => typeof o.id === 'string' && typeof o.title === 'string' && typeof o.status === 'string')
    .filter((o) => o.status !== 'completed')
    .map((o) => item('mstodo', 'task', text(o.id), text(o.title), { appName: 'Microsoft To Do', detail: list, due: dateOnly(rec(o.dueDateTime).dateTime), link: 'https://to-do.office.com/tasks/', ...(listId ? { list: listId } : {}) }))
}

export function normalizeTodoist(data: unknown): ExternalItem[] {
  return dedupe(
    findObjects(data, (o) => (typeof o.id === 'string' || typeof o.id === 'number') && typeof o.content === 'string' && ('project_id' in o || 'checked' in o || 'is_completed' in o || 'priority' in o))
      .filter((o) => !o.checked && !o.is_completed)
      .map((o) => {
        const id = String(o.id)
        return item('todoist', 'task', id, text(o.content), { due: dateOnly(rec(o.due).date), link: text(o.url) || `https://app.todoist.com/app/task/${id}` })
      }),
  )
}

export function normalizeGoogleTasks(data: unknown): ExternalItem[] {
  return dedupe(
    findObjects(data, (o) => typeof o.id === 'string' && typeof o.title === 'string' && (o.status === 'needsAction' || o.status === 'completed'))
      .filter((o) => o.status === 'needsAction' && text(o.title))
      .map((o) =>
        item('googletasks', 'task', text(o.id), text(o.title), {
          detail: text(o.task_list_title) || text(o.taskListTitle) || text(o.tasklist_title) || text(o.list_title) || undefined,
          list: text(o.task_list_id) || text(o.taskListId) || text(o.tasklist_id) || text(o.tasklistId) || text(o.list_id) || undefined,
          due: dateOnly(o.due),
          link: text(o.webViewLink) || 'https://tasks.google.com/',
        }),
      ),
  )
}
