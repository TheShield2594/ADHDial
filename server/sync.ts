import { externalDraft, externalKey, type Data, type Op, type Task, type TaskSource } from '../shared/model.ts'
import type { DB } from './db.ts'
import { uid } from './db.ts'
import type { ComposioHub, TaskListing } from './composio.ts'

/**
 * Two-way task sync with connected apps (Todoist, Google Tasks, Microsoft To Do).
 *
 * The rule a person can hold in their head: a task exists in both places, and done in one is
 * done in the other. Specifically, comparing ADHDial with each app's list of open tasks:
 *
 *   open there, not here            → bring it into the brain dump
 *   open there, done here           → complete it there
 *   gone there, open here           → it was finished (or removed) there: complete it here
 *   reopened here after being done  → reopen it there; if the app can't, it becomes a plain task
 *   reopened there after being done → reopen it here
 *   renamed / re-dated there        → follows here, unless it was also edited here
 *
 * Deleting here ("let it go") never deletes there — the task just stops being brought in.
 * `plan` is pure; everything that touches the network is in `syncTasks`.
 */

export interface Push {
  taskId: string
  source: TaskSource
  to: 'done' | 'open'
}

export interface Plan {
  ops: Op[]
  pushes: Push[]
}

const withSource = (t: Task, patch: Partial<TaskSource>): Op => ({ type: 'updateTask', args: { id: t.id, patch: { source: { ...t.source!, ...patch } } } })

export function plan(d: Data, listings: TaskListing[], newId: () => string, now: number): Plan {
  const ops: Op[] = []
  const pushes: Push[] = []
  const hidden = new Set(d.hiddenExternal ?? [])
  for (const listing of listings) {
    const open = new Map(listing.items.map((i) => [i.key, i]))
    const mine = d.tasks.filter((t) => t.source?.kind === 'task' && t.source.app === listing.app)
    const have = new Set(mine.map((t) => externalKey(t.source)))

    let n = 0
    for (const item of listing.items) {
      if (have.has(item.key) || hidden.has(item.key)) continue
      ops.push({ type: 'addTask', args: { id: newId(), now: now + n++, draft: externalDraft(item) } })
    }

    for (const t of mine) {
      const src = t.source!
      const there = open.get(externalKey(src))
      if (t.status === 'done') {
        // Still open there: either it hasn't heard yet, or it was reopened there after we both agreed it was done.
        if (there && src.closed) ops.push({ type: 'reopenTask', args: { id: t.id } }, withSource(t, { closed: false }))
        else if (there) pushes.push({ taskId: t.id, source: src, to: 'done' })
        else if (!src.closed && listing.complete) ops.push(withSource(t, { closed: true }))
        continue
      }
      if (there) {
        // Follow a rename or new date from the app, but never over an edit made here.
        const seen = src.seen ?? { title: t.title, due: t.due }
        const next = { title: there.title, due: there.due ?? null }
        const patch: Partial<Task> = {}
        if (next.title !== seen.title && t.title === seen.title) patch.title = next.title
        if (next.due !== seen.due && t.due === seen.due) patch.due = next.due
        const moved = next.title !== seen.title || next.due !== seen.due || !src.seen || !!src.closed || (there.list ?? src.list) !== src.list
        if (moved) ops.push({ type: 'updateTask', args: { id: t.id, patch: { ...patch, source: { ...src, seen: next, closed: false, ...(there.list ? { list: there.list } : {}) } } } })
      } else if (listing.complete) {
        // Only trust "it's gone" when we saw the whole list.
        if (src.closed) pushes.push({ taskId: t.id, source: src, to: 'open' })
        else ops.push({ type: 'completeTask', args: { id: t.id, now } }, withSource(t, { closed: true }))
      }
    }
  }
  return { ops, pushes }
}

/** Ops that record what happened to each push. A failed push changes nothing, so it is retried next time. */
export function settle(d: Data, results: { push: Push; ok: boolean | 'unsupported' }[]): Op[] {
  const ops: Op[] = []
  for (const { push, ok } of results) {
    const t = d.tasks.find((x) => x.id === push.taskId)
    if (!t?.source || ok === false) continue
    if (ok === 'unsupported') {
      // The app can't take this change (e.g. Todoist can't reopen): let the task live on here on its own.
      if (push.to === 'open') ops.push({ type: 'updateTask', args: { id: t.id, patch: { source: null } } })
      continue
    }
    ops.push(withSource(t, { closed: push.to === 'done' }))
  }
  return ops
}

const MIN_GAP = 90_000
const state = new Map<string, { at: number; running: Promise<void> | null }>()

/**
 * Sync one person's tasks. Safe to call often: runs are spaced out and never overlap.
 * `force` skips the spacing (used right after someone completes or reopens a synced task).
 */
export function syncTasks(db: DB, hub: ComposioHub, userId: string, force = false): Promise<void> {
  if (!hub.configured || hub.keyProblem) return Promise.resolve()
  const s = state.get(userId) ?? { at: 0, running: null }
  state.set(userId, s)
  if (s.running) return s.running
  if (!force && Date.now() - s.at < MIN_GAP) return Promise.resolve()
  s.at = Date.now()
  s.running = run(db, hub, userId)
    .catch((e) => console.error(`Task sync failed for ${userId}:`, (e as Error).message))
    .finally(() => {
      s.running = null
    })
  return s.running
}

async function run(db: DB, hub: ComposioHub, userId: string) {
  const bridge = hub.forUser(userId)
  const listings = await bridge.taskListings()
  if (!listings.length) return
  // Plan against the data as it is *after* the network round-trip, so nothing done meanwhile is lost.
  const { ops, pushes } = plan(db.load(userId).data, listings, uid, Date.now())
  if (ops.length) db.apply(userId, ops)
  if (!pushes.length) return
  const results: { push: Push; ok: boolean | 'unsupported' }[] = []
  for (const push of pushes) {
    try {
      results.push({ push, ok: (await bridge.pushStatus(push.source, push.to)) ? true : 'unsupported' })
    } catch (e) {
      console.error(`Could not mark a ${push.source.app} task ${push.to}:`, (e as Error).message)
      results.push({ push, ok: false })
    }
  }
  const after = settle(db.load(userId).data, results)
  if (after.length) db.apply(userId, after)
}

/** True when a batch of ops finished or reopened a task that lives in a connected app. */
export function touchesSynced(before: Data, ops: Op[]): boolean {
  const synced = new Set(before.tasks.filter((t) => t.source?.kind === 'task').map((t) => t.id))
  return ops.some((o) => (o.type === 'completeTask' || o.type === 'reopenTask') && synced.has(o.args.id) || (o.type === 'updateTask' && synced.has(o.args.id) && 'status' in (o.args.patch ?? {})))
}
