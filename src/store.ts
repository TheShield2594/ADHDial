import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  applyOp,
  dayKey,
  emptyData,
  enqueueOp,
  normalize,
  seedData,
  TRASH_MS,
  type CheckIn,
  type Data,
  type Draft,
  type Note,
  type Op,
  type Project,
  type Settings,
  type Status,
  type Task,
} from '../shared/model'
import { setDayStart, uid } from './lib/util'

export type { CheckIn, Draft, Energy, FocusLog, Note, Project, Settings, Status, Step, Task } from '../shared/model'

export type SyncStatus = 'local' | 'connecting' | 'synced' | 'saving' | 'offline' | 'signedout'

export interface Account {
  id: string
  email: string
  name: string
  role: 'admin' | 'member'
  createdAt: number
}

interface Actions {
  addTask: (d: Draft) => string
  updateTask: (id: string, patch: Partial<Task>) => void
  /** Into Recently let go (restorable for 30 days), or gone at once with `forever` */
  deleteTask: (id: string, forever?: boolean) => void
  /** Back from Recently let go */
  undeleteTask: (id: string) => void
  undeleteNote: (id: string) => void
  /** Clear Recently let go: these items, or everything older than 30 days */
  purgeTrash: (ids?: string[]) => void
  /** Undo helpers: put something back exactly as it was */
  restoreTask: (task: Task) => void
  restoreNote: (note: Note) => void
  restoreProject: (project: Project, taskIds: string[]) => void
  /** Returns the id of the next copy when the task repeats */
  completeTask: (id: string) => string | null
  /** `restore` (from Undo) puts back the status, step ticks and breadcrumb from before completion */
  reopenTask: (id: string, restore?: { status?: Status; steps?: Record<string, boolean>; leftOff?: string }) => void
  toggleStep: (taskId: string, stepId: string) => void
  addStep: (taskId: string, text: string) => void
  removeStep: (taskId: string, stepId: string) => void
  editStep: (taskId: string, stepId: string, text: string) => void
  moveStep: (taskId: string, stepId: string, to: number) => void
  /** `ids`: a list as she now sees it, top first */
  reorderTasks: (ids: string[]) => void
  planForToday: (id: string, big?: boolean) => void
  /** Plan for any day: today, or a later one (YYYY-MM-DD). It shows on Today when that day comes. */
  planFor: (id: string, day: string) => void
  /** Out of every list until `until`, then on Today */
  snooze: (id: string, until: string) => void
  unsnooze: (id: string) => void
  unplan: (id: string) => void
  rollOver: (id: string) => void
  /** Count a plan day that came and went with this task still open (once per day, idempotent) */
  carryForward: (id: string) => void
  /** "Not for me": stop offering this item from a connected app */
  hideExternal: (key: string) => void

  addProject: (p: Partial<Project> & { name: string }) => string
  updateProject: (id: string, patch: Partial<Project>) => void
  deleteProject: (id: string) => void
  undeleteProject: (id: string) => void

  addNote: (n?: Partial<Note>) => string
  updateNote: (id: string, patch: Partial<Note>) => void
  deleteNote: (id: string, forever?: boolean) => void

  checkIn: (c: CheckIn) => void
  /** `blockId` identifies the focus block, so logging it twice (retry, two tabs) counts once. */
  logFocus: (taskId: string | null, minutes: number, blockId?: string) => void
  saveShutdown: (text: string) => void
  saveReview: (week: string, text: string) => void
  updateSettings: (s: Partial<Settings>) => void
  finishOnboarding: (name: string) => void
  importAll: (data: unknown) => boolean
  /** The shared focus timer (see lib/focus.ts, which wraps these) */
  focusOp: (op: FocusOp) => void
}

export type FocusOp = Extract<Op, { type: 'startFocus' | 'pauseFocus' | 'resumeFocus' | 'extendFocus' | 'stopFocus' | 'finishFocus' | 'setFocusTask' }>

interface State extends Data, Actions {
  syncStatus: SyncStatus
  /** Ops applied locally but not yet confirmed by the server */
  pending: Op[]
  /** Server version our data is based on */
  version: number
  /** Signed-in account (null in local-only mode) */
  account: Account | null
}

/** Hook the sync engine installs to hear about every local op. */
let onOp: ((op: Op) => void) | null = null
export const setOpListener = (fn: ((op: Op) => void) | null) => {
  onOp = fn
}

/** How many ops at the front of `pending` are on their way to the server (they must not be merged into). */
let inFlight = 0
export const setInFlight = (n: number) => {
  inFlight = n
}

const pickData = (s: Data): Data => ({
  tasks: s.tasks,
  projects: s.projects,
  notes: s.notes,
  checkIns: s.checkIns,
  focusLog: s.focusLog,
  shutdowns: s.shutdowns,
  settings: s.settings,
  onboarded: s.onboarded,
  hiddenExternal: s.hiddenExternal,
  reviews: s.reviews,
  trash: s.trash,
  focus: s.focus,
})

export const useStore = create<State>()(
  persist(
    (set, get) => {
      const dispatch = (op: Op) => {
        set((s) => ({ ...applyOp(pickData(s), op), pending: onOp ? enqueueOp(s.pending, op, inFlight) : s.pending }))
        onOp?.(op)
      }
      const now = () => Date.now()
      const today = () => dayKey()
      return {
        ...seedData(dayKey(), uid),
        settings: { ...emptyData().settings, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
        syncStatus: 'local',
        pending: [],
        version: 0,
        account: null,

        addTask: (draft) => {
          const id = uid()
          dispatch({ type: 'addTask', args: { id, now: now(), draft } })
          return id
        },
        updateTask: (id, patch) => dispatch({ type: 'updateTask', args: { id, patch } }),
        deleteTask: (id, forever) => dispatch({ type: 'deleteTask', args: { id, ...(forever ? { forever } : { now: now() }) } }),
        undeleteTask: (id) => dispatch({ type: 'undeleteTask', args: { id } }),
        undeleteNote: (id) => dispatch({ type: 'undeleteNote', args: { id } }),
        purgeTrash: (ids) => {
          const before = now() - TRASH_MS
          const t = get().trash
          const due = ids ? ids.length > 0 : [...t.tasks, ...t.notes, ...t.projects].some((x) => x.deletedAt < before)
          if (due) dispatch({ type: 'purgeTrash', args: ids ? { ids } : { before } })
        },
        restoreTask: (task) => dispatch({ type: 'restoreTask', args: { task } }),
        restoreNote: (note) => dispatch({ type: 'restoreNote', args: { note } }),
        restoreProject: (project, taskIds) => dispatch({ type: 'restoreProject', args: { project, taskIds } }),
        completeTask: (id) => {
          const t = get().tasks.find((x) => x.id === id)
          const nextId = t?.repeat && t.status !== 'done' ? uid() : null
          dispatch({ type: 'completeTask', args: { id, now: now(), today: today(), ...(nextId ? { nextId } : {}) } })
          return nextId
        },
        reopenTask: (id, restore) => dispatch({ type: 'reopenTask', args: { id, ...(restore ? { restore } : {}) } }),
        toggleStep: (taskId, stepId) => dispatch({ type: 'toggleStep', args: { taskId, stepId } }),
        addStep: (taskId, text) => dispatch({ type: 'addStep', args: { taskId, id: uid(), text } }),
        removeStep: (taskId, stepId) => dispatch({ type: 'removeStep', args: { taskId, stepId } }),
        editStep: (taskId, stepId, text) => dispatch({ type: 'editStep', args: { taskId, stepId, text } }),
        moveStep: (taskId, stepId, to) => dispatch({ type: 'moveStep', args: { taskId, stepId, to } }),
        reorderTasks: (ids) => dispatch({ type: 'reorderTasks', args: { ids } }),
        planForToday: (id, big = false) => dispatch({ type: 'planForToday', args: { id, today: today(), big } }),
        planFor: (id, day) =>
          dispatch({ type: 'planForToday', args: { id, today: day > today() ? day : today(), big: false, ...(day > today() ? { asOf: today() } : {}) } }),
        snooze: (id, until) => dispatch({ type: 'snoozeTask', args: { id, until, today: today() } }),
        unsnooze: (id) => dispatch({ type: 'unsnoozeTask', args: { id } }),
        unplan: (id) => dispatch({ type: 'unplan', args: { id } }),
        rollOver: (id) => dispatch({ type: 'rollOver', args: { id, today: today() } }),
        carryForward: (id) => dispatch({ type: 'carryForward', args: { id, today: today() } }),
        hideExternal: (key) => dispatch({ type: 'hideExternal', args: { key } }),

        addProject: (project) => {
          const id = uid()
          dispatch({ type: 'addProject', args: { id, now: now(), project } })
          return id
        },
        updateProject: (id, patch) => dispatch({ type: 'updateProject', args: { id, patch } }),
        deleteProject: (id) => dispatch({ type: 'deleteProject', args: { id, now: now() } }),
        undeleteProject: (id) => dispatch({ type: 'undeleteProject', args: { id } }),

        addNote: (note = {}) => {
          const id = uid()
          dispatch({ type: 'addNote', args: { id, now: now(), note } })
          return id
        },
        updateNote: (id, patch) => dispatch({ type: 'updateNote', args: { id, now: now(), patch } }),
        deleteNote: (id, forever) => dispatch({ type: 'deleteNote', args: { id, ...(forever ? { forever } : { now: now() }) } }),

        checkIn: (checkIn) => dispatch({ type: 'checkIn', args: { day: today(), checkIn } }),
        logFocus: (taskId, minutes, blockId) => dispatch({ type: 'logFocus', args: { id: blockId ?? uid(), taskId, minutes, now: now() } }),
        saveShutdown: (text) => dispatch({ type: 'saveShutdown', args: { day: today(), text } }),
        saveReview: (week, text) => dispatch({ type: 'saveReview', args: { week, text } }),
        updateSettings: (patch) => dispatch({ type: 'updateSettings', args: { patch } }),
        finishOnboarding: (name) => dispatch({ type: 'finishOnboarding', args: { name } }),
        focusOp: (op) => dispatch(op),
        importAll: (data) => {
          try {
            dispatch({ type: 'importAll', args: { data: normalize(data) } })
            return true
          } catch {
            return false
          }
        },
      }
    },
    {
      name: 'adhdial-v1',
      version: 9,
      partialize: (s) => ({ ...pickData(s), pending: s.pending, version: s.version, account: s.account }),
      migrate: (persisted) => {
        // v1 had no timezone / pending / version, v4 no day-start hour, v5 no task order or waiting, v6 no trash, v7 no shared focus timer, v8 no projects in the trash — normalize fills the gaps
        const p = persisted as Partial<State>
        try {
          return { ...normalize(p), pending: p.pending ?? [], version: p.version ?? 0, account: p.account ?? null } as unknown as State
        } catch {
          return p as State
        }
      },
    },
  ),
)

// "Today" follows her own day-start hour everywhere dayKey() is used.
setDayStart(useStore.getState().settings.dayStartsAt)
useStore.subscribe((s, prev) => {
  if (s.settings.dayStartsAt !== prev.settings.dayStartsAt) setDayStart(s.settings.dayStartsAt)
})

export const getData = (): Data => pickData(useStore.getState())

/** Replace data with the server's copy, re-applying anything still in flight on top. */
export function rebase(server: Data, version: number, stillPending: Op[]) {
  let d = server
  const kept: Op[] = []
  for (const op of stillPending) {
    try {
      d = applyOp(d, op)
      kept.push(op)
    } catch {
      /* op no longer applies — drop it so it can't poison the next batch */
    }
  }
  useStore.setState({ ...d, version, pending: kept })
}

export const exportState = () => ({ app: 'ADHDial', version: 2, exportedAt: new Date().toISOString(), ...getData() })
