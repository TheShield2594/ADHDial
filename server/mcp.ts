import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import {
  addDays,
  byOrder,
  CARRY_PROMPT_AT,
  carryCount,
  ENERGIES,
  logicalDay,
  safeDayStart,
  externalDraft,
  freshExternal,
  repeatLabel,
  REPEAT_UNITS,
  reviewWeek,
  safeRepeat,
  safeTimeZone,
  STATUSES,
  suggestTasks,
  upcoming,
  WEEKDAY_SHORT,
  weekOf,
  type Data,
  type Energy,
  type Op,
  type Repeat,
  type Task,
} from '../shared/model.ts'
import type { DB } from './db.ts'
import { uid } from './db.ts'
import type { ComposioHub } from './composio.ts'
import { dayRange, fmtTime, zoned } from './time.ts'

const INSTRUCTIONS = `ADHDial is the personal task, project and notes system of someone with ADHD.
You are helping them run their day. Be warm, brief and concrete. Never shame — no "overdue", say "carried over".
Good habits:
- Capture first, organise later: when they mention anything to do, call brain_dump immediately.
- Keep "today" small: at most 3 Big tasks. If they over-plan, gently suggest moving things to tomorrow.
- When they're stuck, call break_down_task with 3-6 tiny, physical first steps ("open the doc", not "work on report").
- When they ask what to do, call suggest_next with their current energy and the time they have before the next calendar event.
- Turn time into clock times ("done by 3:40") — time blindness is real.
- When a task is blocked on someone else ("waiting for Sam's numbers"), set status "waiting" with waiting_on and a follow_up date instead of leaving it in Up next.
- Lists are in their own order; keep it unless they ask to reorder (reorder_tasks).
- "Deal with it next Tuesday": reschedule to that date, with snooze if they want it out of sight until then. upcoming shows what's ahead.
- Celebrate completions briefly.
Tasks, projects and notes can be referenced by id or by (part of) their title.`

const ok = (value: unknown) => ({ content: [{ type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) }] })
const fail = (msg: string) => ({ content: [{ type: 'text' as const, text: msg }], isError: true })

class UserError extends Error {}

const weekdayName = z.enum(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])
const repeatInput = z
  .object({
    every: z.number().int().min(1).max(365).default(1),
    unit: z.enum(REPEAT_UNITS as [Repeat['unit'], ...Repeat['unit'][]]),
    on_days: z.array(weekdayName).optional().describe('Weekly only: the weekdays it falls on, e.g. ["mon","thu"]'),
    after_done: z.boolean().optional().describe('Count the next date from when it was finished ("water plants 3 days after I last did"), not from the schedule'),
  })
  .describe(
    'Repeat after it is done: {unit:"day"|"weekday"|"week"|"month", every:N, on_days?, after_done?}. The next copy appears when this one is completed. null stops repeating.',
  )

/** The MCP's repeat input as the model's rule. */
function toRepeat(r: z.infer<typeof repeatInput> | null | undefined): Repeat | null {
  if (!r) return null
  return safeRepeat({
    every: r.every,
    unit: r.unit,
    ...(r.on_days?.length ? { days: r.on_days.map((d) => WEEKDAY_SHORT.findIndex((w) => w.toLowerCase() === d)) } : {}),
    ...(r.after_done ? { from: 'done' } : {}),
  })
}

/** An MCP server scoped to one ADHDial account (resolved from its personal API token). */
export function createMcpServer(store: DB, userId: string, hub: ComposioHub) {
  const db = {
    get data() {
      return store.load(userId).data
    },
    today: () => store.today(userId),
    apply: (ops: Op[]) => store.apply(userId, ops),
  }
  const cal = hub.forUser(userId)
  const server = new McpServer({ name: 'adhdial', version: '1.0.0' }, { instructions: INSTRUCTIONS })

  const tz = () => safeTimeZone(db.data.settings.timezone)
  /** The day (in their timezone, with their day-start hour) that a timestamp belongs to. */
  const dayOf = (ms: number) => logicalDay(new Date(ms), tz(), db.data.settings.dayStartsAt)
  const now = () => Date.now()
  const apply = (...ops: Op[]) => db.apply(ops).data

  /** Completing a repeating task also creates its next copy, which needs an id and "today". */
  const complete = (t: Task): Extract<Op, { type: 'completeTask' }> => ({
    type: 'completeTask',
    args: { id: t.id, now: now(), today: db.today(), ...(t.repeat && t.status !== 'done' ? { nextId: uid() } : {}) },
  })

  const projectName = (d: Data, id: string | null) => (id ? d.projects.find((p) => p.id === id)?.name ?? null : null)
  const view = (t: Task, d: Data = db.data) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    project: projectName(d, t.projectId),
    energy: t.energy,
    estimate_minutes: t.estimate,
    minutes_spent: t.spent || undefined,
    planned_for: t.plannedFor,
    big3: t.big || undefined,
    due: t.due,
    left_off: t.leftOff || undefined,
    waiting_on: t.status === 'waiting' ? t.waitingOn || '(not said)' : undefined,
    follow_up: t.status === 'waiting' ? t.followUp ?? undefined : undefined,
    snoozed_until: t.snoozedUntil && t.snoozedUntil > db.today() && t.status !== 'done' ? t.snoozedUntil : undefined,
    carried_over_times: carryCount(t, db.today()) || undefined,
    repeats: t.repeat ? repeatLabel(t.repeat) : undefined,
    steps: t.steps.length ? t.steps.map((s) => `${s.done ? '[x]' : '[ ]'} ${s.text} (${s.id})`) : undefined,
    notes: t.notes || undefined,
  })

  function findTask(ref: string): Task {
    const d = db.data
    const byId = d.tasks.find((t) => t.id === ref)
    if (byId) return byId
    const q = ref.trim().toLowerCase()
    const exact = d.tasks.filter((t) => t.title.toLowerCase() === q)
    if (exact.length === 1) return exact[0]
    const hits = d.tasks.filter((t) => t.title.toLowerCase().includes(q)).sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'))
    const open = hits.filter((t) => t.status !== 'done')
    if (open.length === 1) return open[0]
    if (hits.length === 1) return hits[0]
    if (!hits.length) throw new UserError(`No task matches "${ref}". Try list_tasks.`)
    throw new UserError(`"${ref}" matches several tasks: ${hits.slice(0, 8).map((t) => `${t.title} (${t.id})`).join('; ')}. Use the id.`)
  }

  function findProjectId(ref: string | undefined, create = false): string | null | undefined {
    if (ref === undefined) return undefined
    if (!ref.trim()) return null
    const d = db.data
    const q = ref.trim().toLowerCase()
    const p = d.projects.find((x) => x.id === ref) ?? d.projects.find((x) => x.name.toLowerCase() === q) ?? d.projects.find((x) => x.name.toLowerCase().includes(q))
    if (p) return p.id
    if (create) {
      const id = uid()
      apply({ type: 'addProject', args: { id, now: now(), project: { name: ref.trim() } } })
      return id
    }
    throw new UserError(`No project called "${ref}". Existing: ${d.projects.map((x) => x.name).join(', ') || 'none'}.`)
  }

  class NotFound extends UserError {}

  /** Exact id/title, or a single unambiguous partial match — never a guess, since callers may overwrite it. */
  function findNote(ref: string) {
    const q = ref.trim().toLowerCase()
    const notes = db.data.notes
    const exact = notes.find((x) => x.id === ref) ?? notes.filter((x) => x.title.trim().toLowerCase() === q)[0]
    if (exact) {
      const same = notes.filter((x) => x.title.trim().toLowerCase() === q)
      if (same.length > 1) throw new UserError(`Several notes are titled "${ref}": ${same.map((n) => n.id).join(', ')}. Use the id.`)
      return exact
    }
    const partial = notes.filter((x) => x.title.toLowerCase().includes(q))
    if (partial.length === 1) return partial[0]
    if (!partial.length) throw new NotFound(`No note matches "${ref}".`)
    throw new UserError(`"${ref}" matches several notes: ${partial.slice(0, 8).map((n) => `${n.title || 'Untitled'} (${n.id})`).join('; ')}. Use the exact title or id.`)
  }

  async function calendarFor(day: string, days = 1) {
    if (!cal.configured) return { available: false as const, reason: 'Composio not configured' }
    try {
      const [a, b] = dayRange(day, tz(), days, safeDayStart(db.data.settings.dayStartsAt))
      const events = await cal.events(a, b, tz())
      return {
        available: true as const,
        events: events.map((e) => ({
          title: e.title,
          when: e.allDay ? 'all day' : `${fmtTime(e.start, tz())}–${fmtTime(e.end, tz())}`,
          start: e.start,
          end: e.end,
          location: e.location,
        })),
      }
    } catch (e) {
      return { available: false as const, reason: (e as Error).message }
    }
  }

  /** Wrap a handler so expected problems come back as friendly tool errors, not protocol errors. */
  const safe =
    <A,>(fn: (a: A) => unknown | Promise<unknown>) =>
    async (a: A) => {
      try {
        return ok(await fn(a))
      } catch (e) {
        return fail(e instanceof UserError ? e.message : `Something went wrong: ${(e as Error).message}`)
      }
    }

  const taskRef = z.string().describe('Task id, or (part of) its title')
  const energy = z.enum(ENERGIES as [string, ...string[]])

  /* ───────────── overview ───────────── */

  server.registerTool(
    'get_today',
    {
      title: 'Today overview',
      description:
        "Everything about today: check-in (energy/mood/intention), Big 3, other planned tasks, tasks carried over from earlier days, what's done, focus minutes, today's calendar, and the note they left themselves yesterday. Call this first in most conversations.",
      annotations: { readOnlyHint: true },
    },
    safe(async () => {
      const d = db.data
      const today = db.today()
      const planned = d.tasks.filter((t) => t.plannedFor === today && t.status !== 'done')
      const doneToday = d.tasks.filter((t) => t.doneAt && dayOf(t.doneAt) === today)
      const focusMin = d.focusLog.filter((f) => dayOf(f.at) === today).reduce((a, f) => a + f.minutes, 0)
      const remaining = planned.reduce((a, t) => a + Math.max(0, (t.estimate ?? 0) - t.spent), 0)
      return {
        date: today,
        now: new Date().toLocaleTimeString('en-US', { timeZone: tz(), hour: 'numeric', minute: '2-digit' }),
        timezone: tz(),
        name: d.settings.name || undefined,
        check_in: d.checkIns[today] ?? 'not checked in yet — consider asking how their energy is',
        note_from_yesterday: d.shutdowns[addDays(today, -1)] || undefined,
        week_is_about: d.reviews?.[weekOf(today)] || undefined,
        big3: planned.filter((t) => t.big).sort(byOrder).map((t) => view(t)),
        also_today: planned.filter((t) => !t.big).sort(byOrder).map((t) => view(t)),
        waiting_to_check_on: d.tasks.filter((t) => t.status === 'waiting' && t.followUp && t.followUp <= today).map((t) => view(t)),
        planned_minutes_remaining: remaining,
        carried_over: d.tasks.filter((t) => t.plannedFor && t.plannedFor < today && t.status !== 'done' && t.status !== 'waiting').map((t) => view(t)),
        done_today: doneToday.map((t) => t.title),
        focus_minutes_today: focusMin,
        inbox_unsorted: d.tasks.filter((t) => t.status === 'inbox').length,
        calendar: await calendarFor(today),
      }
    }),
  )

  server.registerTool(
    'suggest_next',
    {
      title: 'Suggest what to do next',
      description:
        "Pick the best next task(s) for right now, to beat decision paralysis. Ranks today's Big 3, in-progress work, energy match, deadlines, and fit within the time available. Waiting tasks are left out. Returns the top 3 with their first unfinished step.",
      inputSchema: {
        energy: energy.optional().describe("Current energy. Defaults to today's check-in."),
        minutes_available: z.number().int().positive().optional().describe('Minutes until the next commitment, if known'),
      },
      annotations: { readOnlyHint: true },
    },
    safe(({ energy: e, minutes_available }) => {
      const today = db.today()
      const en = (e ?? db.data.checkIns[today]?.energy ?? null) as Task['energy']
      const list = suggestTasks(db.data, today, en, minutes_available).slice(0, 3)
      if (!list.length) return 'Nothing is ready to do. Maybe sort the brain dump, or enjoy the break.'
      return list.map((t) => ({ ...view(t), first_step: t.steps.find((s) => !s.done)?.text }))
    }),
  )

  /* ───────────── tasks ───────────── */

  server.registerTool(
    'list_tasks',
    {
      title: 'List tasks',
      description: 'List or search tasks. By default returns open tasks (not done), newest first.',
      inputSchema: {
        status: z.enum(STATUSES as [string, ...string[]]).optional().describe('inbox = unsorted brain dump, next, doing, done, someday, waiting (on someone else)'),
        project: z.string().optional().describe('Project name or id'),
        query: z.string().optional().describe('Text to search in titles and notes'),
        planned_for: z.string().optional().describe('YYYY-MM-DD'),
        limit: z.number().int().min(1).max(200).default(50),
      },
      annotations: { readOnlyHint: true },
    },
    safe(({ status, project, query, planned_for, limit }) => {
      const pid = project ? findProjectId(project) : undefined
      const q = query?.toLowerCase()
      const list = db.data.tasks
        .filter((t) => (status ? t.status === status : t.status !== 'done'))
        .filter((t) => pid === undefined || t.projectId === pid)
        .filter((t) => !planned_for || t.plannedFor === planned_for)
        .filter((t) => !q || t.title.toLowerCase().includes(q) || t.notes.toLowerCase().includes(q))
        .sort(byOrder)
        .slice(0, limit)
      return { count: list.length, tasks: list.map((t) => view(t)) }
    }),
  )

  server.registerTool(
    'get_task',
    { title: 'Get a task', description: 'Full details of one task.', inputSchema: { task: taskRef }, annotations: { readOnlyHint: true } },
    safe(({ task }) => view(findTask(task))),
  )

  server.registerTool(
    'brain_dump',
    {
      title: 'Brain dump',
      description:
        'Capture one or more thoughts/to-dos into the unsorted inbox with zero friction. Use this whenever the person mentions something they need to do, remember, or might do. Sorting happens later.',
      inputSchema: { items: z.array(z.string().min(1)).min(1).describe('One thought per item') },
    },
    safe(({ items }) => {
      const t = now()
      apply(...items.map((title, i) => ({ type: 'addTask' as const, args: { id: uid(), now: t + i, draft: { title: title.trim(), status: 'inbox' as const } } })))
      return `Caught ${items.length} item${items.length > 1 ? 's' : ''} in the Brain Dump.`
    }),
  )

  server.registerTool(
    'add_task',
    {
      title: 'Add a task',
      description: 'Create a fully specified task (use brain_dump for quick capture).',
      inputSchema: {
        title: z.string().min(1),
        notes: z.string().optional(),
        project: z.string().optional().describe('Project name or id; a new project is created if the name is unknown'),
        energy: energy.optional().describe('Energy the task needs'),
        estimate_minutes: z.number().int().positive().optional(),
        today: z.boolean().optional().describe('Plan it for today'),
        big3: z.boolean().optional().describe("Make it one of today's Big 3 (implies today)"),
        due: z.string().optional().describe('Real deadline, YYYY-MM-DD'),
        steps: z.array(z.string()).optional().describe('Tiny concrete steps'),
        status: z.enum(['next', 'doing', 'someday', 'inbox']).default('next'),
        repeat: repeatInput.optional(),
      },
    },
    safe((a) => {
      const id = uid()
      const draft = {
        title: a.title,
        notes: a.notes ?? '',
        status: a.status,
        projectId: findProjectId(a.project, true) ?? null,
        energy: (a.energy ?? null) as Task['energy'],
        estimate: a.estimate_minutes ?? null,
        due: a.due ?? null,
        steps: (a.steps ?? []).map((text) => ({ id: uid(), text, done: false })),
        repeat: toRepeat(a.repeat),
      }
      const ops: Op[] = [{ type: 'addTask', args: { id, now: now(), draft } }]
      if (a.today || a.big3) ops.push({ type: 'planForToday', args: { id, today: db.today(), big: !!a.big3 } })
      const d = apply(...ops)
      const t = d.tasks.find((x) => x.id === id)!
      return { created: view(t, d), note: a.big3 && !t.big ? 'Big 3 is already full, so it was added to today as a regular task.' : undefined }
    }),
  )

  server.registerTool(
    'update_task',
    {
      title: 'Update a task',
      description: 'Change any field of a task. Only the fields you pass are changed.',
      inputSchema: {
        task: taskRef,
        title: z.string().optional(),
        notes: z.string().optional(),
        status: z.enum(STATUSES as [string, ...string[]]).optional(),
        project: z.string().optional().describe('Project name/id, or empty string to remove'),
        energy: energy.nullable().optional(),
        estimate_minutes: z.number().int().positive().nullable().optional(),
        due: z.string().nullable().optional(),
        left_off: z.string().optional().describe('"Where I left off" breadcrumb'),
        repeat: repeatInput.nullable().optional(),
        waiting_on: z.string().optional().describe('Who or what it is waiting on (use with status "waiting")'),
        follow_up: z.string().nullable().optional().describe('YYYY-MM-DD to check back on a waiting task; it shows up on Today then'),
      },
    },
    safe((a) => {
      const t = findTask(a.task)
      const patch: Partial<Task> = {}
      if (a.title !== undefined) patch.title = a.title
      if (a.notes !== undefined) patch.notes = a.notes
      if (a.status !== undefined) patch.status = a.status as Task['status']
      if (a.project !== undefined) patch.projectId = findProjectId(a.project, true) ?? null
      if (a.energy !== undefined) patch.energy = a.energy as Task['energy']
      if (a.estimate_minutes !== undefined) patch.estimate = a.estimate_minutes
      if (a.due !== undefined) patch.due = a.due
      if (a.left_off !== undefined) patch.leftOff = a.left_off
      if (a.repeat !== undefined) patch.repeat = toRepeat(a.repeat)
      if (a.waiting_on !== undefined) patch.waitingOn = a.waiting_on
      if (a.follow_up !== undefined) {
        if (a.follow_up !== null && !/^\d{4}-\d{2}-\d{2}$/.test(a.follow_up)) throw new UserError('follow_up must be YYYY-MM-DD.')
        patch.followUp = a.follow_up
      }
      const ops: Op[] = []
      const wantDone = patch.status === 'done'
      if (wantDone) delete patch.status
      // Reopening a finished task clears its completion before the new status is applied.
      if (patch.status && t.status === 'done') ops.push({ type: 'reopenTask', args: { id: t.id } })
      if (Object.keys(patch).length) ops.push({ type: 'updateTask', args: { id: t.id, patch } })
      // Complete with the rule this update sets, so a new repeat takes effect on this very completion.
      if (wantDone) ops.push(complete({ ...t, ...patch, status: t.status }))
      const d = ops.length ? apply(...ops) : db.data
      return view(d.tasks.find((x) => x.id === t.id)!, d)
    }),
  )

  server.registerTool(
    'complete_task',
    { title: 'Complete a task', description: 'Mark a task done (all its steps too). Celebrate it!', inputSchema: { task: taskRef } },
    safe(({ task }) => {
      const t = findTask(task)
      const op = complete(t)
      const d = apply(op)
      const today = db.today()
      const n = d.tasks.filter((x) => x.doneAt && dayOf(x.doneAt) === today).length
      const next = op.args.nextId ? d.tasks.find((x) => x.id === op.args.nextId) : undefined
      return `Done: "${t.title}". That's ${n} win${n === 1 ? '' : 's'} today.${next ? ` It repeats, so the next one is planned for ${next.plannedFor ?? next.due}.` : ''}`
    }),
  )

  server.registerTool(
    'delete_task',
    {
      title: 'Let a task go',
      description: 'Let a task go. It moves to "Recently let go" in Settings, where it can be restored for 30 days.',
      inputSchema: { task: taskRef },
      annotations: { destructiveHint: true },
    },
    safe(({ task }) => {
      const t = findTask(task)
      apply({ type: 'deleteTask', args: { id: t.id, now: Date.now() } })
      return `Let go of "${t.title}". It can be restored from Recently let go for 30 days.`
    }),
  )

  server.registerTool(
    'plan_today',
    {
      title: 'Plan for today',
      description: "Put a task on today's list, optionally as one of the Big 3. Moves it out of the inbox if needed.",
      inputSchema: { task: taskRef, big3: z.boolean().default(false) },
    },
    safe(({ task, big3 }) => {
      const t = findTask(task)
      const d = apply({ type: 'planForToday', args: { id: t.id, today: db.today(), big: big3 } })
      const after = d.tasks.find((x) => x.id === t.id)!
      return big3 && !after.big ? `Added to today. Big 3 is full (${d.settings.bigLimit}) — demote one first if this matters more.` : `"${t.title}" is on today${after.big ? ' as a Big 3' : ''}.`
    }),
  )

  server.registerTool(
    'reschedule',
    {
      title: 'Plan a task for another day',
      description:
        'Move a task to tomorrow (no guilt), plan it for any later day (YYYY-MM-DD), or remove its date entirely. With snooze, it stays out of every list until that day, then shows up on Today ("deal with this next Tuesday").',
      inputSchema: {
        task: taskRef,
        to: z
          .union([z.enum(['tomorrow', 'unscheduled']), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected "tomorrow", "unscheduled" or YYYY-MM-DD')])
          .default('tomorrow'),
        snooze: z.boolean().default(false).describe('Hide it from lists until that day'),
      },
    },
    safe(({ task, to, snooze }) => {
      const t = findTask(task)
      const today = db.today()
      if (to === 'unscheduled') {
        apply({ type: 'unplan', args: { id: t.id } })
        return `"${t.title}" is no longer scheduled.`
      }
      const day = to === 'tomorrow' ? addDays(today, 1) : to
      if (day <= today) throw new UserError(`${day} isn't after today (${today}). Use plan_today for today.`)
      if (snooze) apply({ type: 'snoozeTask', args: { id: t.id, until: day, today } })
      else if (to === 'tomorrow') apply({ type: 'rollOver', args: { id: t.id, today } })
      else apply({ type: 'planForToday', args: { id: t.id, today: day, big: false, asOf: today } })
      return `"${t.title}" is ${snooze ? 'snoozed until' : 'planned for'} ${day}${snooze ? '; it stays out of the lists until then' : ''}.`
    }),
  )

  server.registerTool(
    'upcoming',
    {
      title: 'What’s coming up',
      description: 'The next days (tomorrow onwards), day by day: tasks planned or snoozed until then, deadlines, waiting tasks to check back on, and repeating tasks.',
      inputSchema: { days: z.number().int().min(1).max(31).default(14) },
      annotations: { readOnlyHint: true },
    },
    safe(({ days }) =>
      upcoming(db.data, db.today(), days).map((d) => ({
        day: d.day,
        items: d.items.map((i) => ({ id: i.task.id, title: i.task.title, why: i.projected ? 'repeats (a later round)' : i.kind })),
      })),
    ),
  )

  server.registerTool(
    'break_down_task',
    {
      title: 'Break a task into tiny steps',
      description:
        'Add small, concrete, physical steps to a task. Great when someone is stuck or procrastinating. The first step should be almost embarrassingly small (e.g. "open the spreadsheet").',
      inputSchema: { task: taskRef, steps: z.array(z.string().min(1)).min(1).max(12), replace: z.boolean().default(false).describe('Remove existing steps first') },
    },
    safe(({ task, steps, replace }) => {
      const t = findTask(task)
      const ops: Op[] = []
      if (replace) t.steps.forEach((s) => ops.push({ type: 'removeStep', args: { taskId: t.id, stepId: s.id } }))
      steps.forEach((text) => ops.push({ type: 'addStep', args: { taskId: t.id, id: uid(), text } }))
      const d = apply(...ops)
      return view(d.tasks.find((x) => x.id === t.id)!, d)
    }),
  )

  server.registerTool(
    'toggle_step',
    {
      title: 'Tick a step',
      description: 'Check or uncheck one step of a task.',
      inputSchema: { task: taskRef, step: z.string().describe('Step id or (part of) its text') },
    },
    safe(({ task, step }) => {
      const t = findTask(task)
      const q = step.toLowerCase()
      const s = t.steps.find((x) => x.id === step) ?? t.steps.find((x) => x.text.toLowerCase().includes(q))
      if (!s) throw new UserError(`No step matching "${step}" on "${t.title}".`)
      apply({ type: 'toggleStep', args: { taskId: t.id, stepId: s.id } })
      return `${s.done ? 'Unchecked' : 'Checked'}: ${s.text}`
    }),
  )

  server.registerTool(
    'edit_step',
    {
      title: 'Edit or move a step',
      description: 'Change the text of one step of a task, and/or move it to another position (1 = first).',
      inputSchema: {
        task: taskRef,
        step: z.string().describe('Step id or (part of) its text'),
        text: z.string().min(1).optional(),
        position: z.number().int().min(1).optional(),
      },
    },
    safe(({ task, step, text, position }) => {
      const t = findTask(task)
      const q = step.toLowerCase()
      const s = t.steps.find((x) => x.id === step) ?? t.steps.find((x) => x.text.toLowerCase().includes(q))
      if (!s) throw new UserError(`No step matching "${step}" on "${t.title}".`)
      const ops: Op[] = []
      if (text !== undefined) ops.push({ type: 'editStep', args: { taskId: t.id, stepId: s.id, text } })
      if (position !== undefined) ops.push({ type: 'moveStep', args: { taskId: t.id, stepId: s.id, to: position - 1 } })
      const d = ops.length ? apply(...ops) : db.data
      return view(d.tasks.find((x) => x.id === t.id)!, d)
    }),
  )

  server.registerTool(
    'reorder_tasks',
    {
      title: 'Put tasks in order',
      description:
        "Put some tasks in the order given (first = top), e.g. today's Big 3 or a project's Up next. Only these tasks swap places among themselves; everything else keeps its place.",
      inputSchema: { tasks: z.array(taskRef).min(2).max(100) },
    },
    safe(({ tasks }) => {
      const ids = tasks.map((r) => findTask(r).id)
      const d = apply({ type: 'reorderTasks', args: { ids } })
      return ids.map((id, i) => `${i + 1}. ${d.tasks.find((t) => t.id === id)!.title}`).join('\n')
    }),
  )

  /* ───────────── check-in & wins ───────────── */

  server.registerTool(
    'log_check_in',
    {
      title: 'Daily check-in',
      description: "Record today's energy (low/medium/high), mood 1-5, and an optional one-line intention.",
      inputSchema: { energy, mood: z.number().int().min(1).max(5).default(3), intention: z.string().default('') },
    },
    safe(({ energy: e, mood, intention }) => {
      apply({ type: 'checkIn', args: { day: db.today(), checkIn: { energy: e as Energy, mood: mood as 1 | 2 | 3 | 4 | 5, intention } } })
      return 'Checked in.'
    }),
  )

  server.registerTool(
    'get_wins',
    {
      title: 'Wins',
      description: 'What got done recently, focus time, and how their time estimates compare to reality. Use it to encourage, never to judge.',
      inputSchema: { days: z.number().int().min(1).max(90).default(7) },
      annotations: { readOnlyHint: true },
    },
    safe(({ days }) => {
      const since = Date.now() - days * 86_400_000
      const d = db.data
      const done = d.tasks.filter((t) => t.doneAt && t.doneAt >= since).sort((a, b) => b.doneAt! - a.doneAt!)
      const cal = d.tasks.filter((t) => t.doneAt && t.estimate && t.spent > 0)
      return {
        days,
        done_count: done.length,
        done: done.map((t) => ({ title: t.title, on: dayOf(t.doneAt!) })),
        focus_minutes: d.focusLog.filter((f) => f.at >= since).reduce((a, f) => a + f.minutes, 0),
        estimate_multiplier: cal.length >= 3 ? +(cal.reduce((a, t) => a + t.spent / t.estimate!, 0) / cal.length).toFixed(2) : null,
      }
    }),
  )

  server.registerTool(
    'get_week_review',
    {
      title: 'Weekly review',
      description:
        "Everything for a weekly review: the last 7 days' wins and focus time, Someday tasks to keep or let go, each project's why and next step, tasks that keep being carried, waiting tasks, and what this week was meant to be about.",
      annotations: { readOnlyHint: true },
    },
    safe(() => {
      const d = db.data
      const today = db.today()
      const since = Date.now() - 7 * 86_400_000
      return {
        intentions_for_week_of: reviewWeek(today),
        this_week_was_about: d.reviews?.[weekOf(today)] || undefined,
        wins: d.tasks.filter((t) => t.doneAt && t.doneAt >= since).map((t) => t.title),
        focus_minutes: d.focusLog.filter((f) => f.at >= since).reduce((a, f) => a + f.minutes, 0),
        someday: d.tasks.filter((t) => t.status === 'someday').sort(byOrder).map((t) => ({ id: t.id, title: t.title })),
        projects: d.projects
          .filter((p) => !p.archived)
          .map((p) => {
            const next = d.tasks.filter((t) => t.projectId === p.id && (t.status === 'next' || t.status === 'doing')).sort(byOrder)[0]
            return { id: p.id, name: `${p.emoji} ${p.name}`, why: p.why || '(no why yet)', next_step: next ? next.title : '(none yet: ask for one)' }
          }),
        keeps_being_carried: d.tasks.filter((t) => t.status !== 'done' && carryCount(t, today) >= CARRY_PROMPT_AT).map((t) => view(t, d)),
        waiting: d.tasks.filter((t) => t.status === 'waiting').map((t) => view(t, d)),
      }
    }),
  )

  server.registerTool(
    'save_week_intentions',
    {
      title: 'Save what the week is about',
      description: "Save one or two intentions for the week (the end of a weekly review). They're shown on Today all week. On Friday to Sunday this is for the coming week.",
      inputSchema: { text: z.string().max(2000) },
    },
    safe(({ text }) => {
      const week = reviewWeek(db.today())
      apply({ type: 'saveReview', args: { week, text: text.trim() } })
      return `Saved for the week of ${week}.`
    }),
  )

  /* ───────────── projects ───────────── */

  server.registerTool(
    'list_projects',
    { title: 'List projects', description: 'All active projects with progress and their "why".', annotations: { readOnlyHint: true } },
    safe(() =>
      db.data.projects
        .filter((p) => !p.archived)
        .map((p) => {
          const ts = db.data.tasks.filter((t) => t.projectId === p.id)
          return {
            id: p.id,
            name: `${p.emoji} ${p.name}`,
            why: p.why || undefined,
            open: ts.filter((t) => t.status !== 'done').length,
            doing: ts.filter((t) => t.status === 'doing').map((t) => t.title),
            done: ts.filter((t) => t.status === 'done').length,
          }
        }),
    ),
  )

  server.registerTool(
    'create_project',
    {
      title: 'Create a project',
      description: 'Create a project. Always try to capture *why* it matters — it helps on low-motivation days.',
      inputSchema: { name: z.string().min(1), emoji: z.string().optional(), why: z.string().optional() },
    },
    safe(({ name, emoji, why }) => {
      const id = uid()
      apply({ type: 'addProject', args: { id, now: now(), project: { name, ...(emoji ? { emoji } : {}), why: why ?? '' } } })
      return { id, name }
    }),
  )

  /* ───────────── notes ───────────── */

  server.registerTool(
    'search_notes',
    {
      title: 'Search notes',
      description: 'Search the second-brain notes by text and/or #tag. Returns titles and a snippet.',
      inputSchema: { query: z.string().optional(), tag: z.string().optional().describe('Without the #') },
      annotations: { readOnlyHint: true },
    },
    safe(({ query, tag }) => {
      const q = query?.toLowerCase()
      const tg = tag?.toLowerCase().replace(/^#/, '')
      return db.data.notes
        .filter((n) => !q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q))
        .filter((n) => !tg || n.body.toLowerCase().includes(`#${tg}`))
        .slice(0, 30)
        .map((n) => ({ id: n.id, title: n.title || 'Untitled', snippet: n.body.slice(0, 160), updated: new Date(n.updatedAt).toISOString() }))
    }),
  )

  server.registerTool(
    'read_note',
    { title: 'Read a note', description: 'Full text of a note (by id or title).', inputSchema: { note: z.string() }, annotations: { readOnlyHint: true } },
    safe(({ note }) => {
      const n = findNote(note)
      return { id: n.id, title: n.title, body: n.body }
    }),
  )

  server.registerTool(
    'write_note',
    {
      title: 'Write a note',
      description:
        'Create a note, or append to / replace an existing one (matched by title). Markdown-lite: # headings, - bullets, - [ ] checkboxes, [[Other note]] links, #tags.',
      inputSchema: { title: z.string().min(1), body: z.string(), mode: z.enum(['create', 'append', 'replace']).default('append') },
    },
    safe(({ title, body, mode }) => {
      let existing
      try {
        existing = mode === 'create' ? undefined : findNote(title)
      } catch (e) {
        if (!(e instanceof NotFound)) throw e // ambiguous: ask, don't create a duplicate or overwrite
        existing = undefined
      }
      if (!existing) {
        const id = uid()
        apply({ type: 'addNote', args: { id, now: now(), note: { title, body } } })
        return `Created note "${title}".`
      }
      const next = mode === 'replace' ? body : `${existing.body.replace(/\s+$/, '')}\n\n${body}`
      apply({ type: 'updateNote', args: { id: existing.id, now: now(), patch: { body: next } } })
      return `${mode === 'replace' ? 'Replaced' : 'Appended to'} "${existing.title}".`
    }),
  )

  /* ───────────── calendar (Composio) ───────────── */

  server.registerTool(
    'calendar_events',
    {
      title: 'Calendar events',
      description: "Events from their connected calendars (Google Calendar and/or Outlook, via Composio) for a day or range. Use to find real free time before suggesting work.",
      inputSchema: { date: z.string().optional().describe('YYYY-MM-DD, default today'), days: z.number().int().min(1).max(14).default(1) },
      annotations: { readOnlyHint: true },
    },
    safe(async ({ date, days }) => calendarFor(date ?? db.today(), days)),
  )

  server.registerTool(
    'schedule_time_block',
    {
      title: 'Block time for a task',
      description:
        "Timebox a task: create a calendar event for it (via Composio) in Google Calendar or Outlook, whichever they connected (their choice in Settings when both are). Uses the task's estimate unless minutes is given. Also plans the task for that day.",
      inputSchema: {
        task: taskRef,
        start: z.string().describe('"HH:MM" today (their timezone), or "YYYY-MM-DD HH:MM", or a full ISO timestamp'),
        minutes: z.number().int().min(5).max(480).optional(),
      },
    },
    safe(async ({ task, start, minutes }) => {
      const t = findTask(task)
      let at: Date
      const validTime = (hm: string) => {
        const [h, m] = hm.split(':').map(Number)
        if (!(h >= 0 && h <= 23 && m >= 0 && m <= 59)) throw new UserError(`"${hm}" isn't a valid time.`)
      }
      const validDate = (ymd: string) => {
        const [y, mo, d] = ymd.split('-').map(Number)
        const dt = new Date(Date.UTC(y, mo - 1, d))
        if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) throw new UserError(`"${ymd}" isn't a real date.`)
      }
      if (/^\d{1,2}:\d{2}$/.test(start)) {
        validTime(start)
        // Times before their day starts (say 1:30 with a 4 am start) are later tonight, not this morning.
        const tonight = Number(start.split(':')[0]) < db.data.settings.dayStartsAt
        at = zoned(tonight ? addDays(db.today(), 1) : db.today(), start, tz())
      } else if (/^\d{4}-\d{2}-\d{2}[ T]\d{1,2}:\d{2}$/.test(start)) {
        validDate(start.slice(0, 10))
        validTime(start.slice(11))
        at = zoned(start.slice(0, 10), start.slice(11), tz())
      } else at = new Date(start)
      if (isNaN(at.getTime())) throw new UserError(`Couldn't understand start time "${start}".`)
      if (!cal.configured) throw new UserError('Calendar is not connected (Composio not configured on the server).')
      const mins = minutes ?? Math.max(15, (t.estimate ?? 30) - t.spent)
      const calendar = await cal.createEvent({ title: `🎯 ${t.title}`, start: at, minutes: mins, description: 'Time block from ADHDial', timezone: tz() }, db.data.settings.blockCalendar)
      const day = dayOf(at.getTime())
      // Same planning op as "today", aimed at the block's day, so the Big 3 limit applies to that day.
      apply({ type: 'planForToday', args: { id: t.id, today: day, big: t.big, asOf: db.today() } })
      return `Blocked ${mins} min for "${t.title}" at ${fmtTime(at.toISOString(), tz())} on ${day} in ${calendar}.`
    }),
  )

  /* ───────────── connected apps (Composio) ───────────── */

  server.registerTool(
    'app_items',
    {
      title: 'Waiting in their apps',
      description:
        "Things waiting in the apps they connected: mail they starred/flagged themselves (Gmail, Outlook) and open tasks (Todoist, Google Tasks, Microsoft To Do). Items already kept as ADHDial tasks or dismissed are left out. Offer a few at a time — don't read out a long list.",
      annotations: { readOnlyHint: true },
    },
    safe(async () => {
      if (!cal.configured) return { available: false as const, reason: 'Composio not configured' }
      try {
        const { items, errors } = await cal.items()
        return {
          available: true as const,
          items: freshExternal(db.data, items).map((i) => ({ key: i.key, app: i.appName, kind: i.kind, title: i.title, detail: i.detail, due: i.due ?? undefined, link: i.link })),
          problems: errors.length ? errors : undefined,
        }
      } catch (e) {
        return { available: false as const, reason: (e as Error).message }
      }
    }),
  )

  server.registerTool(
    'keep_app_item',
    {
      title: 'Keep an app item',
      description: 'Bring one item from app_items into their ADHDial brain dump as a task (by its key), or dismiss it so it stops being offered. Only do this when they say so.',
      inputSchema: { key: z.string().describe('The item key from app_items'), action: z.enum(['keep', 'dismiss']).default('keep') },
    },
    safe(async ({ key, action }) => {
      if (action === 'dismiss') {
        apply({ type: 'hideExternal', args: { key } })
        return `Okay, "${key}" won't be offered again.`
      }
      const hit = freshExternal(db.data, (await cal.items()).items).find((i) => i.key === key)
      if (!hit) throw new NotFound(`No waiting item with key "${key}". It may already be in ADHDial.`)
      const id = uid()
      apply({ type: 'addTask', args: { id, now: Date.now(), draft: externalDraft(hit) } })
      return `Added "${hit.title}" to their brain dump (${id}).`
    }),
  )

  /* ───────────── prompts ───────────── */

  server.registerPrompt(
    'plan_my_day',
    { title: 'Plan my day', description: 'A gentle, ADHD-friendly morning planning conversation.' },
    () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Help me plan today with ADHDial. Call get_today first. If I haven't checked in, ask my energy (low/medium/high) and log it. Look at my calendar for real free time. Help me pick at most 3 Big tasks that fit my energy and time, break the first one into tiny steps, and tell me what to start with and when I'll be done (as a clock time). Keep it short and kind.`,
          },
        },
      ],
    }),
  )

  server.registerPrompt(
    'wind_down',
    { title: 'Wind down', description: 'End-of-day shutdown ritual.' },
    () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Walk me through my ADHDial wind-down. Call get_today. Celebrate what I finished. For each unfinished task on today, ask: tomorrow, unscheduled, or let it go? For anything in progress, ask where I left off and save it with update_task left_off. Brain-dump anything still on my mind. Keep it under 5 minutes.`,
          },
        },
      ],
    }),
  )

  server.registerPrompt(
    'weekly_review',
    { title: 'Weekly review', description: 'A short, kind weekly look back and ahead (about 10 minutes).' },
    () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Walk me through my ADHDial weekly review. Call get_week_review. Celebrate the week's wins (even small ones). Go through Someday a few at a time: keep, bring back (update_task status next) or let go (delete_task). For each project, check its why still holds and that it has a next step; add one with add_task if not. For tasks that keep being carried, ask: break it down, park it in Someday, or let it go? For waiting tasks, ask if they've arrived. Finally ask what the coming week is about and save it with save_week_intentions. Never mention streaks or what didn't get done. Keep it to about 10 minutes.`,
          },
        },
      ],
    }),
  )

  return server
}
