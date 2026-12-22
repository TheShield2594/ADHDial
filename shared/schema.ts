/**
 * What each op's arguments must look like. The server checks every op a client sends against
 * these before applying it, so a malformed patch is refused (400) instead of being half-written:
 * coerced in SQLite but kept raw in memory, where it could crash a screen later.
 *
 * Kept apart from model.ts so the browser bundle doesn't pull in zod. Unknown keys are dropped.
 */
import { z } from 'zod'
import { BLOCK_CALENDARS, ENERGIES, REPEAT_UNITS, STATUSES, type BlockCalendar, type Energy, type OpType, type Repeat, type Status } from './model.ts'

const id = z.string().min(1).max(200)
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD')
const time = z.number().finite().nonnegative()
const text = z.string().max(100_000)
const status = z.enum(STATUSES as [Status, ...Status[]])
const energy = z.enum(ENERGIES as [Energy, ...Energy[]])
const minutes = z.number().finite().min(0).max(100_000)
const clockHour = z.number().int().min(0).max(23)

const step = z.object({ id, text, done: z.boolean() })
const source = z.object({ app: z.string().max(200), id: z.string().max(500), link: z.string().max(4000).optional() })
const repeat = z.object({
  every: z.number().finite().min(1).max(365),
  unit: z.enum(REPEAT_UNITS as [Repeat['unit'], ...Repeat['unit'][]]),
  day: z.number().int().min(1).max(31).optional(),
  days: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  from: z.literal('done').optional(),
  next: z.string().optional(),
})

/** Every field a task patch or draft may set. */
const taskFields = {
  title: text,
  notes: text,
  status,
  projectId: id.nullable(),
  energy: energy.nullable(),
  estimate: minutes.nullable(),
  spent: minutes,
  steps: z.array(step),
  plannedFor: day.nullable(),
  big: z.boolean(),
  due: day.nullable(),
  leftOff: text,
  rolledOver: z.number().int().min(0).max(100_000),
  carriedFrom: day.nullable(),
  doneAt: time.nullable(),
  source: source.nullable(),
  repeat: repeat.nullable(),
  order: z.number().finite(),
  waitingOn: text,
  followUp: day.nullable(),
  snoozedUntil: day.nullable(),
}
const taskPatch = z.object(taskFields).partial()
const draft = taskPatch.extend({ title: text })
/** A whole task, as Undo hands it back. normalizeTask fills anything missing. */
const wholeTask = z.object({ ...taskFields, id, createdAt: time }).partial().extend({ id, title: text })

const projectFields = {
  name: z.string().max(500),
  emoji: z.string().max(40),
  color: z.string().max(40),
  why: text,
  archived: z.boolean(),
}
const project = z.object({ ...projectFields, id, createdAt: time })

const noteFields = { title: text, body: z.string().max(2_000_000), pinned: z.boolean() }
const note = z.object({ ...noteFields, id, createdAt: time, updatedAt: time })

const settingsPatch = z
  .object({
    theme: z.enum(['auto', 'light', 'dark']),
    scheme: z.enum(['moonstone', 'ocean', 'sand', 'lavender']),
    calm: z.boolean(),
    focusMinutes: z.number().finite().min(1).max(600),
    breakMinutes: z.number().finite().min(1).max(600),
    sound: z.boolean(),
    bigLimit: z.number().int().min(1).max(10),
    wipLimit: z.number().int().min(1).max(50),
    name: z.string().max(200),
    timezone: z.string().max(100),
    dayStartsAt: z.number().int().min(0).max(12),
    dayEndsAt: z.number().int().min(12).max(24),
    reviewDay: z.number().int().min(0).max(6).nullable(),
    blockCalendar: z.enum(BLOCK_CALENDARS as [BlockCalendar, ...BlockCalendar[]]),
    timeAnchor: z.union([z.literal(0), z.literal(30), z.literal(60)]),
    anchorFrom: z.number().int().min(0).max(24),
    anchorTo: z.number().int().min(0).max(24),
    focusNudge: z.boolean(),
    remindFocus: z.boolean(),
    remindDueAt: clockHour.nullable(),
    remindBigAt: clockHour.nullable(),
    remindWindDownAt: clockHour.nullable(),
    quietFrom: clockHour.nullable(),
    quietTo: clockHour,
  })
  .partial()

const checkIn = z.object({ energy, mood: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]), intention: text })

/** One schema per op type. The mapped type makes a new op without a schema a compile error. */
export const opArgs: { [K in OpType]: z.ZodType } = {
  addTask: z.object({ id, now: time, draft }),
  updateTask: z.object({ id, patch: taskPatch }),
  deleteTask: z.object({ id, now: time.optional(), forever: z.boolean().optional() }),
  restoreTask: z.object({ task: wholeTask }),
  undeleteTask: z.object({ id }),
  completeTask: z.object({ id, now: time, today: day.optional(), nextId: id.optional() }),
  reopenTask: z.object({
    id,
    restore: z.object({ status: status.optional(), steps: z.record(z.string(), z.boolean()).optional(), leftOff: text.optional() }).optional(),
  }),
  toggleStep: z.object({ taskId: id, stepId: id }),
  addStep: z.object({ taskId: id, id, text }),
  removeStep: z.object({ taskId: id, stepId: id }),
  editStep: z.object({ taskId: id, stepId: id, text }),
  moveStep: z.object({ taskId: id, stepId: id, to: z.number().int().min(0).max(10_000) }),
  reorderTasks: z.object({ ids: z.array(id).max(10_000) }),
  planForToday: z.object({ id, today: day, big: z.boolean().optional(), asOf: day.optional() }),
  unplan: z.object({ id }),
  rollOver: z.object({ id, today: day }),
  carryForward: z.object({ id, today: day }),
  snoozeTask: z.object({ id, until: day, today: day }),
  unsnoozeTask: z.object({ id }),

  addProject: z.object({ id, now: time, project: z.object(projectFields).partial().extend({ name: projectFields.name }) }),
  updateProject: z.object({ id, patch: z.object(projectFields).partial() }),
  deleteProject: z.object({ id, now: time.optional() }),
  undeleteProject: z.object({ id }),
  restoreProject: z.object({ project, taskIds: z.array(id).max(100_000) }),

  addNote: z.object({ id, now: time, note: z.object(noteFields).partial().optional() }),
  updateNote: z.object({ id, now: time, patch: z.object(noteFields).partial() }),
  deleteNote: z.object({ id, now: time.optional(), forever: z.boolean().optional() }),
  restoreNote: z.object({ note }),
  undeleteNote: z.object({ id }),
  purgeTrash: z.object({ before: time.optional(), ids: z.array(id).max(10_000).optional() }),

  checkIn: z.object({ day, checkIn }),
  logFocus: z.object({ id, taskId: id.nullable(), minutes: z.number().finite().min(0).max(1440), now: time }),
  saveShutdown: z.object({ day, text }),
  saveReview: z.object({ week: day, text }),
  updateSettings: z.object({ patch: settingsPatch }),
  finishOnboarding: z.object({ name: z.string().max(200) }),
  hideExternal: z.object({ key: z.string().min(1).max(1000) }),
  // The whole dataset is checked (and repaired) by normalize() instead.
  importAll: z.object({ data: z.unknown() }),

  startFocus: z.object({ phase: z.enum(['focus', 'break']), minutes: z.number().finite().min(1).max(600), now: time, blockId: id.optional() }),
  pauseFocus: z.object({ now: time }),
  resumeFocus: z.object({ now: time }),
  extendFocus: z.object({ minutes: z.number().finite().min(1).max(120) }),
  stopFocus: z.object({ now: time }),
  finishFocus: z.object({ endsAt: time, now: time }),
  setFocusTask: z.object({ taskId: id.nullable() }),
}

/** The op with clean arguments, or a short reason it was refused. */
export function parseOp(raw: unknown): { ok: true; op: { type: OpType; args: unknown } } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'An op must be an object.' }
  const { type, args } = raw as { type?: unknown; args?: unknown }
  if (typeof type !== 'string') return { ok: false, error: 'An op type must be a string.' }
  if (!Object.prototype.hasOwnProperty.call(opArgs, type)) return { ok: false, error: `Unknown op: ${type.slice(0, 50)}` }
  const r = opArgs[type as OpType].safeParse(args)
  if (!r.success) {
    const issue = r.error.issues[0]
    return { ok: false, error: `${type}: ${issue.path.join('.') || 'args'} — ${issue.message}` }
  }
  return { ok: true, op: { type: type as OpType, args: r.data } }
}
