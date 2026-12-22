// The pure model: queueing edits for sync, repeating tasks and undo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'tsx/esm/api'

register()
const { applyOp, emptyData, enqueueOp, isSnoozed, nextOccurrence, normalize, repeatLabel, takeBatch, upcoming } = await import('../shared/model.ts')

const run = (d, ...ops) => ops.reduce(applyOp, d)
const withTask = (task) => run(emptyData(), { type: 'addTask', args: { id: 't', now: 1, draft: { status: 'next', ...task } } })

test('typing queues one op per field, not one per keystroke', () => {
  let q = []
  for (const body of ['h', 'he', 'hel', 'hell', 'hello']) q = enqueueOp(q, { type: 'updateNote', args: { id: 'n', now: body.length, patch: { body } } })
  assert.equal(q.length, 1)
  assert.deepEqual(q[0].args, { id: 'n', now: 5, patch: { body: 'hello' } })

  q = enqueueOp(q, { type: 'updateNote', args: { id: 'n', now: 6, patch: { title: 'T' } } })
  assert.deepEqual(q[0].args.patch, { body: 'hello', title: 'T' }, 'patches to the same note merge')
  q = enqueueOp(q, { type: 'updateNote', args: { id: 'other', now: 7, patch: { body: 'x' } } })
  assert.equal(q.length, 2, 'another note is its own op')
})

test('merging never reorders changes or touches ops already sent', () => {
  const edit = (title) => ({ type: 'updateTask', args: { id: 't', patch: { title } } })
  let q = [edit('a')]
  q = enqueueOp(q, { type: 'completeTask', args: { id: 't', now: 1 } })
  q = enqueueOp(q, edit('b'))
  assert.equal(q.length, 3, 'an edit after a different op is not folded back past it')

  const sent = [edit('a')]
  assert.equal(enqueueOp(sent, edit('ab'), 1).length, 2, 'in-flight op is left alone')
  assert.equal(enqueueOp([edit('a'), edit('x')].slice(0, 2), edit('ab'), 1).length, 2, 'but the next unsent one merges')
})

test('batches stay under the server limits and always make progress', () => {
  const ops = Array.from({ length: 450 }, (_, i) => ({ type: 'deleteTask', args: { id: String(i) } }))
  assert.equal(takeBatch(ops, 200, 1e6).length, 200)
  const big = [{ type: 'updateNote', args: { id: 'n', now: 1, patch: { body: 'x'.repeat(5000) } } }, ...ops]
  assert.equal(takeBatch(big, 200, 1000).length, 1, 'an oversized first op still goes alone')
  assert.equal(takeBatch(ops, 200, 1000).length < 200, true, 'byte budget caps the batch')
})

test('next occurrence keeps the schedule, skips missed ones, never lands today', () => {
  assert.equal(nextOccurrence({ every: 1, unit: 'day' }, '2026-12-01', '2026-12-01'), '2026-12-02')
  assert.equal(nextOccurrence({ every: 1, unit: 'week' }, '2026-11-02', '2026-12-01'), '2026-12-07', 'missed weeks skipped, still Mondays')
  assert.equal(nextOccurrence({ every: 1, unit: 'month' }, '2026-01-31', '2026-02-01'), '2026-02-28', 'month end is clamped')
  assert.equal(nextOccurrence({ every: 1, unit: 'weekday' }, '2026-12-04', '2026-12-04'), '2026-12-07', 'Friday → Monday')
  assert.equal(nextOccurrence({ every: 2, unit: 'week' }, '2026-12-01', '2026-12-01'), '2026-12-15')
})

test('completing a repeating task leaves a fresh copy; un-ticking takes it back', () => {
  const d0 = withTask({ title: 'Pay rent', due: '2026-12-01', plannedFor: '2026-11-30', repeat: { every: 1, unit: 'month' }, steps: [{ id: 's', text: 'Open bank', done: true }] })
  const d1 = run(d0, { type: 'completeTask', args: { id: 't', now: 10, today: '2026-12-01', nextId: 'n' } })
  const next = d1.tasks.find((t) => t.id === 'n')
  assert.equal(d1.tasks.find((t) => t.id === 't').status, 'done')
  assert.equal(next.due, '2027-01-01')
  assert.equal(next.plannedFor, '2026-12-31', 'planned date moves with the due date')
  assert.deepEqual(next.steps.map((s) => s.done), [false])
  assert.deepEqual(next.repeat, { every: 1, unit: 'month', day: 1 })

  // Same op again (a retried sync) changes nothing.
  assert.equal(run(d1, { type: 'completeTask', args: { id: 't', now: 11, today: '2026-12-01', nextId: 'n2' } }).tasks.length, 2)

  const d2 = run(d1, { type: 'reopenTask', args: { id: 't' } })
  assert.deepEqual(d2.tasks.map((t) => t.id), ['t'])
  assert.equal(d2.tasks[0].repeat.next, undefined)

  // Without a date it comes back one interval from today.
  const d3 = run(withTask({ title: 'Water plants', repeat: { every: 3, unit: 'day' } }), { type: 'completeTask', args: { id: 't', now: 1, today: '2026-12-01', nextId: 'n' } })
  assert.equal(d3.tasks.find((t) => t.id === 'n').plannedFor, '2026-12-04')
})

test('undo puts things back exactly', () => {
  const d0 = run(emptyData(),
    { type: 'addProject', args: { id: 'p', now: 1, project: { name: 'Home' } } },
    { type: 'addTask', args: { id: 't', now: 1, draft: { title: 'Laundry', projectId: 'p' } } },
    { type: 'addNote', args: { id: 'n', now: 1, note: { title: 'Idea' } } })
  const task = d0.tasks[0], note = d0.notes[0], project = d0.projects[0]
  const gone = run(d0, { type: 'deleteTask', args: { id: 't' } }, { type: 'deleteNote', args: { id: 'n' } }, { type: 'deleteProject', args: { id: 'p' } })
  const back = run(gone,
    { type: 'restoreTask', args: { task: { ...task, projectId: null } } },
    { type: 'restoreNote', args: { note } },
    { type: 'restoreProject', args: { project, taskIds: ['t'] } })
  assert.equal(back.tasks[0].projectId, 'p', 'tasks rejoin their project')
  assert.deepEqual(back.notes, d0.notes)
  assert.equal(run(back, { type: 'restoreTask', args: { task } }).tasks.length, 1, 'restoring twice is a no-op')
})

test('bad repeat rules from a backup or patch are cleaned up', () => {
  const d = normalize({ tasks: [{ id: 'a', title: 'x', repeat: { unit: 'fortnight' } }, { id: 'b', title: 'y', repeat: { unit: 'day', every: -4 } }], projects: [], notes: [] })
  assert.equal(d.tasks[0].repeat, null)
  assert.deepEqual(d.tasks[1].repeat, { every: 1, unit: 'day' })
  const p = run(withTask({ title: 'z' }), { type: 'updateTask', args: { id: 't', patch: { repeat: 'daily' } } })
  assert.equal(p.tasks[0].repeat, null)
})

test('review fixes: month day kept, early completion moves on, labels, UTF-8 sizes', () => {
  assert.equal(nextOccurrence({ every: 1, unit: 'month' }, '2026-01-31', '2026-03-01'), '2026-03-31', 'the 31st survives February')
  assert.equal(nextOccurrence({ every: 1, unit: 'month', day: 31 }, '2026-02-28', '2026-03-01'), '2026-03-31', 'a copy remembers its day')
  assert.equal(nextOccurrence({ every: 1, unit: 'week' }, '2026-12-07', '2026-12-01'), '2026-12-14', 'done early: next is one step on, not the same date')
  assert.equal(repeatLabel({ every: 2, unit: 'weekday' }), 'Every 2 weekdays')
  const cjk = { type: 'updateNote', args: { id: 'n', now: 1, patch: { body: '漢'.repeat(400) } } }
  assert.equal(takeBatch([cjk, cjk], 200, 2000).length, 1, '1,200 UTF-8 bytes each, so two do not fit in 2,000')

  const d = run(withTask({ title: 'Rent', due: '2026-01-31', repeat: { every: 1, unit: 'month' } }), { type: 'completeTask', args: { id: 't', now: 1, today: '2026-01-31', nextId: 'n' } })
  assert.deepEqual(d.tasks.find((t) => t.id === 'n').repeat, { every: 1, unit: 'month', day: 31 })
})

test('review fixes: started or edited copies survive un-ticking; undo keeps new steps', () => {
  const base = withTask({ title: 'Plants', repeat: { every: 3, unit: 'day' }, steps: [{ id: 's1', text: 'Fill can', done: false }] })
  const done = run(base, { type: 'completeTask', args: { id: 't', now: 1, today: '2026-12-01', nextId: 'n' } })
  for (const patch of [{ status: 'doing' }, { notes: 'use the blue can' }]) {
    const d = run(done, { type: 'updateTask', args: { id: 'n', patch } }, { type: 'reopenTask', args: { id: 't' } })
    assert.ok(d.tasks.some((t) => t.id === 'n'), `copy kept after ${JSON.stringify(patch)}`)
  }

  // Changing the rule of the finished task keeps the link, so the untouched copy still goes away.
  const changed = run(done, { type: 'updateTask', args: { id: 't', patch: { repeat: { every: 1, unit: 'week' } } } }, { type: 'reopenTask', args: { id: 't' } })
  assert.deepEqual(changed.tasks.map((t) => t.id), ['t'])

  // Undo: status, ticks and breadcrumb come back; a step added after completion stays.
  const later = run(done, { type: 'addStep', args: { taskId: 't', id: 's2', text: 'Water ferns' } })
  const undone = run(later, { type: 'reopenTask', args: { id: 't', restore: { status: 'doing', steps: { s1: false }, leftOff: 'halfway' } } })
  const t = undone.tasks.find((x) => x.id === 't')
  assert.equal(t.status, 'doing')
  assert.equal(t.leftOff, 'halfway')
  assert.deepEqual(t.steps.map((x) => [x.id, x.done]), [['s1', false], ['s2', false]])
})

const { carryCount, logicalDay, pickPool } = await import('../shared/model.ts')
const { parseOp } = await import('../shared/schema.ts')

test('a carry is counted once per missed plan day, however it is noticed', () => {
  let d = withTask({ title: 'Taxes', plannedFor: '2026-03-01' })
  const t = () => d.tasks[0]
  assert.equal(carryCount(t(), '2026-03-02'), 1, 'a passed plan day shows as a carry before it is stored')
  d = run(d, { type: 'carryForward', args: { id: 't', today: '2026-03-02' } })
  assert.equal(t().rolledOver, 1)
  assert.equal(t().plannedFor, '2026-03-01', 'noticing a carry does not move the plan')
  const same = run(d, { type: 'carryForward', args: { id: 't', today: '2026-03-03' } })
  assert.equal(same, d, 'noticing it again (another day, another device) changes nothing')
  d = run(d, { type: 'planForToday', args: { id: 't', today: '2026-03-04' } })
  assert.equal(t().rolledOver, 1, 'keeping it for today does not count the same missed day twice')
  assert.equal(t().plannedFor, '2026-03-04')
  d = run(d, { type: 'rollOver', args: { id: 't', today: '2026-03-04' } })
  assert.equal(t().rolledOver, 2, 'Wind Down "Tomorrow" counts the day it was planned for')
  d = run(d, { type: 'carryForward', args: { id: 't', today: '2026-03-06' } })
  assert.equal(t().rolledOver, 3)
  d = run(d, { type: 'planForToday', args: { id: 't', today: '2026-03-06' } })
  d = run(d, { type: 'planForToday', args: { id: 't', today: '2026-03-06' } })
  assert.equal(t().rolledOver, 3, 'planning for the same day is not a carry')
  const fresh = run(withTask({ title: 'New' }), { type: 'planForToday', args: { id: 't', today: '2026-03-06' } })
  assert.equal(fresh.tasks[0].rolledOver, 0, 'an unplanned task picked for today is not a carry')
})

test('the day starts at the hour she chooses, the same everywhere', () => {
  const at = (iso) => new Date(iso)
  assert.equal(logicalDay(at('2026-03-02T01:30:00Z'), 'UTC', 4), '2026-03-01', '1:30 am is still last night')
  assert.equal(logicalDay(at('2026-03-02T04:00:00Z'), 'UTC', 4), '2026-03-02')
  assert.equal(logicalDay(at('2026-03-02T01:30:00Z'), 'UTC', 0), '2026-03-02', 'midnight start = calendar day')
  assert.equal(logicalDay(at('2026-03-02T06:30:00Z'), 'America/New_York', 4), '2026-03-01', '1:30 am in New York (6:30 UTC) is still last night')
  assert.equal(logicalDay(at('2026-03-02T09:30:00Z'), 'America/New_York', 4), '2026-03-02', '4:30 am in New York is the new day')
  assert.equal(logicalDay(at('2026-03-02T08:30:00Z'), 'America/New_York', 5), '2026-03-01', '3:30 am with a 5 am start')
  const s = run(emptyData(), { type: 'updateSettings', args: { patch: { dayStartsAt: 99 } } }).settings
  assert.equal(s.dayStartsAt, 12, 'clamped to noon at the latest')
  assert.equal(normalize({ tasks: [], projects: [], notes: [] }).settings.dayStartsAt, 4)
})

test('Pick for me ranks like suggest_next and falls back to Up next', () => {
  const today = '2026-03-02'
  let d = run(
    emptyData(),
    { type: 'addTask', args: { id: 'a', now: 1, draft: { title: 'Up next A', status: 'next' } } },
    { type: 'addTask', args: { id: 'b', now: 1, draft: { title: 'Inbox', status: 'inbox' } } },
  )
  assert.deepEqual(pickPool(d, today, null).map((t) => t.id), ['a'], 'nothing planned: Up next, never the inbox')
  d = run(d, { type: 'addTask', args: { id: 'c', now: 1, draft: { title: 'Today', status: 'next', plannedFor: today } } })
  assert.deepEqual(pickPool(d, today, null).map((t) => t.id), ['c'], "today's plan comes first")
})

test('op arguments are checked before they reach the data', () => {
  assert.equal(parseOp({ type: 'updateTask', args: { id: 't', patch: { title: 42 } } }).ok, false)
  assert.equal(parseOp({ type: 'updateTask', args: { id: 't', patch: { steps: null } } }).ok, false)
  assert.equal(parseOp({ type: 'updateTask', args: { id: 't', patch: { plannedFor: 'tomorrow' } } }).ok, false)
  assert.equal(parseOp({ type: 'nope', args: {} }).ok, false)
  assert.equal(parseOp({ type: 'checkIn', args: { day: '2026-03-02', checkIn: { energy: 'low', mood: 9, intention: '' } } }).ok, false)
  const ok = parseOp({ type: 'updateTask', args: { id: 't', patch: { title: 'Fine', due: null, sneaky: 1 } } })
  assert.ok(ok.ok)
  assert.deepEqual(ok.op.args, { id: 't', patch: { title: 'Fine', due: null } }, 'unknown keys are dropped')
  // Everything the app itself sends is accepted.
  for (const op of [
    { type: 'addTask', args: { id: 'x', now: 1, draft: { title: 'T', status: 'next', plannedFor: '2026-03-02' } } },
    { type: 'updateTask', args: { id: 'x', patch: { repeat: { unit: 'week', every: 2 }, estimate: 15, energy: null } } },
    { type: 'completeTask', args: { id: 'x', now: 1, today: '2026-03-02', nextId: 'y' } },
    { type: 'reopenTask', args: { id: 'x', restore: { status: 'next', steps: { s: true }, leftOff: '' } } },
    { type: 'carryForward', args: { id: 'x', today: '2026-03-02' } },
    { type: 'updateSettings', args: { patch: { dayStartsAt: 4, timezone: 'Europe/London', scheme: 'sand' } } },
    { type: 'importAll', args: { data: { tasks: [], projects: [], notes: [] } } },
    { type: 'restoreTask', args: { task: withTask({ title: 'Back' }).tasks[0] } },
    { type: 'logFocus', args: { id: 'b', taskId: null, minutes: 20, now: 1 } },
  ])
    assert.ok(parseOp(op).ok, op.type)
})

test('review fixes: DST-safe day start, time blocks, malformed op types', () => {
  const ny = (iso) => logicalDay(new Date(iso), 'America/New_York', 4)
  // Spring forward (Mar 8 2026, 2 am → 3 am EDT)
  assert.equal(ny('2026-03-08T07:59:59.999Z'), '2026-03-07', '3:59:59.999 EDT is still the night before')
  assert.equal(ny('2026-03-08T08:00:00Z'), '2026-03-08', '4:00 EDT starts the day')
  assert.equal(ny('2026-03-08T08:30:00Z'), '2026-03-08')
  // Fall back (Nov 1 2026, 2 am → 1 am EST)
  assert.equal(ny('2026-11-01T08:30:00Z'), '2026-10-31', '3:30 EST is still the night before')
  assert.equal(ny('2026-11-01T08:59:59.999Z'), '2026-10-31')
  assert.equal(ny('2026-11-01T09:00:00Z'), '2026-11-01', '4:00 EST starts the day')

  // Blocking time on a later day doesn't count today's plan as missed.
  let d = withTask({ title: 'Report', plannedFor: '2026-03-02' })
  d = run(d, { type: 'planForToday', args: { id: 't', today: '2026-03-05', asOf: '2026-03-02' } })
  assert.equal(d.tasks[0].rolledOver, 0)
  assert.equal(d.tasks[0].plannedFor, '2026-03-05')

  const bad = parseOp({ type: { toString: null }, args: {} })
  assert.equal(bad.ok, false)
  assert.ok(parseOp({ type: 'addStep', args: { taskId: 't', id: 's', text: 'x' } }).ok)
  const many = withTask({ title: 'Long', steps: Array.from({ length: 600 }, (_, i) => ({ id: `s${i}`, text: 'x', done: false })) }).tasks[0]
  assert.ok(parseOp({ type: 'restoreTask', args: { task: many } }).ok, 'Undo restores tasks with any number of steps')
})

const { byOrder, reviewWeek, suggestTasks, weekOf } = await import('../shared/model.ts')
const { planTimeline, dayEnd } = await import('../src/lib/timeline.ts')

test('her own order: reorder swaps places among the listed tasks only', () => {
  let d = emptyData()
  for (const [id, now] of [['a', 1], ['b', 2], ['c', 3], ['x', 4]]) d = run(d, { type: 'addTask', args: { id, now, draft: { title: id } } })
  const list = (ids) => d.tasks.filter((t) => ids.includes(t.id)).sort(byOrder).map((t) => t.id)
  assert.deepEqual(list(['a', 'b', 'c', 'x']), ['x', 'c', 'b', 'a'], 'newest on top by default')
  d = run(d, { type: 'reorderTasks', args: { ids: ['a', 'c', 'b'] } })
  assert.deepEqual(list(['a', 'b', 'c']), ['a', 'c', 'b'])
  assert.deepEqual(list(['a', 'b', 'c', 'x']), ['x', 'a', 'c', 'b'], 'a task outside the list keeps its place')
  const same = run(d, { type: 'reorderTasks', args: { ids: ['a', 'c', 'b'] } })
  assert.ok(same.tasks.every((t, i) => t === d.tasks[i]), 'the same order again changes nothing')
  assert.equal(normalize({ tasks: [{ id: 'old', title: 'Old', createdAt: 5 }], projects: [], notes: [] }).tasks[0].order, -5, 'old tasks get an order')
})

test('steps can be edited and moved', () => {
  let d = withTask({ title: 'T', steps: [1, 2, 3].map((n) => ({ id: `s${n}`, text: `step ${n}`, done: false })) })
  d = run(d, { type: 'editStep', args: { taskId: 't', stepId: 's2', text: 'two' } }, { type: 'moveStep', args: { taskId: 't', stepId: 's3', to: 0 } })
  assert.deepEqual(d.tasks[0].steps.map((s) => s.text), ['step 3', 'step 1', 'two'])
  d = run(d, { type: 'moveStep', args: { taskId: 't', stepId: 's3', to: 99 } })
  assert.deepEqual(d.tasks[0].steps.map((s) => s.id), ['s1', 's2', 's3'], 'moving past the end means last')
})

test('waiting: off today, out of Pick for me, back when planned', () => {
  let d = withTask({ title: 'Report', plannedFor: '2026-12-01', big: true })
  d = run(d, { type: 'updateTask', args: { id: 't', patch: { status: 'waiting', waitingOn: 'Sam', followUp: '2026-12-03' } } })
  const t = d.tasks[0]
  assert.equal(t.plannedFor, null)
  assert.equal(t.big, false)
  assert.equal(t.waitingOn, 'Sam')
  assert.equal(suggestTasks(d, '2026-12-01', null).length, 0)
  assert.equal(pickPool(d, '2026-12-01', null).length, 0)
  d = run(d, { type: 'planForToday', args: { id: 't', today: '2026-12-03', big: true } })
  assert.equal(d.tasks[0].status, 'next', 'planning it means it has arrived')
})

test('custom rhythms: chosen weekdays, and counting from when it was done', () => {
  const monThu = { every: 1, unit: 'week', days: [1, 4] }
  assert.equal(nextOccurrence(monThu, '2026-11-30', '2026-11-30'), '2026-12-03', 'Mon → Thu')
  assert.equal(nextOccurrence(monThu, '2026-12-03', '2026-12-03'), '2026-12-07', 'Thu → next Mon')
  assert.equal(nextOccurrence({ ...monThu, every: 2 }, '2026-12-03', '2026-12-03'), '2026-12-14', 'every other week skips a week')
  assert.equal(repeatLabel(monThu), 'Every Mon & Thu')
  assert.equal(repeatLabel({ every: 2, unit: 'week', days: [0, 3, 1] }), 'Every 2 weeks on Mon, Wed & Sun')
  assert.equal(repeatLabel({ every: 3, unit: 'day', from: 'done' }), 'Every 3 days, after I finish')

  // Water plants every 3 days after I last did: done late, so the next one counts from today.
  let d = withTask({ title: 'Water plants', plannedFor: '2026-11-28', repeat: { every: 3, unit: 'day', from: 'done' } })
  d = run(d, { type: 'completeTask', args: { id: 't', now: 2, today: '2026-12-01', nextId: 'n' } })
  const n = d.tasks.find((t) => t.id === 'n')
  assert.equal(n.plannedFor, '2026-12-04')
  assert.equal(n.repeat.from, 'done')
  // From the schedule it would have been the 4th too here, but a bill on the 1st must stay on the 1st:
  d = withTask({ title: 'Bill', due: '2026-11-01', repeat: { every: 1, unit: 'month' } })
  d = run(d, { type: 'completeTask', args: { id: 't', now: 2, today: '2026-11-05', nextId: 'n' } })
  assert.equal(d.tasks.find((t) => t.id === 'n').due, '2026-12-01')
  // Weekday rules survive the copy.
  d = withTask({ title: 'Gym', plannedFor: '2026-11-30', repeat: monThu })
  d = run(d, { type: 'completeTask', args: { id: 't', now: 2, today: '2026-11-30', nextId: 'n' } })
  assert.deepEqual(d.tasks.find((t) => t.id === 'n').repeat.days, [1, 4])
  assert.equal(d.tasks.find((t) => t.id === 'n').plannedFor, '2026-12-03')
})

test('weekly review: filed under the week it is for', () => {
  assert.equal(weekOf('2026-12-03'), '2026-11-30')
  assert.equal(reviewWeek('2026-12-01'), '2026-11-30', 'Tuesday: this week')
  assert.equal(reviewWeek('2026-12-06'), '2026-12-07', 'Sunday: the coming week')
  const d = run(emptyData(), { type: 'saveReview', args: { week: '2026-12-09', text: 'Slides' } })
  assert.deepEqual(d.reviews, { '2026-12-07': 'Slides' })
  assert.deepEqual(normalize({ ...d, reviews: { bad: 1, '2026-12-07': 'Slides' } }).reviews, { '2026-12-07': 'Slides' })
})

test('timeline: tasks fill the gaps between events, in order, and say what will not fit', () => {
  const at = (h, m = 0) => new Date(2026, 11, 1, h, m).getTime()
  const iso = (h, m = 0) => new Date(at(h, m)).toISOString()
  const task = (id, estimate, title = id) => ({ id, title, estimate, spent: 0 })
  const events = [
    { id: 'e1', title: 'Standup', start: iso(9, 30), end: iso(10), allDay: false },
    { id: 'e2', title: '🎯 Blocked one', start: iso(13), end: iso(14), allDay: false },
  ]
  const { slots, busy, overflow } = planTimeline(
    [task('a', 20), task('b', 45), task('c', null), task('blk', 30, 'Blocked one'), task('huge', 600)],
    events,
    at(9, 2),
    at(18),
  )
  const when = Object.fromEntries(slots.map((s) => [s.task.id, [new Date(s.start).getHours(), new Date(s.start).getMinutes()]]))
  assert.deepEqual(when.a, [9, 5], 'starts at the next 5 minutes')
  assert.deepEqual(when.b, [10, 0], 'too long for the gap before standup, so after it')
  assert.deepEqual(when.c, [10, 45])
  assert.equal(slots.find((s) => s.task.id === 'c').guessed, true)
  assert.deepEqual(when.blk, [13, 0], 'a time block from ADHDial holds its own task')
  assert.deepEqual(busy.map((b) => b.id), ['e1'])
  assert.deepEqual(overflow.map((t) => t.id), ['huge'])
  assert.equal(dayEnd(at(1), 18, 4), new Date(2026, 10, 30, 18).getTime(), 'before the day starts, it is still last night')
})

test('plan for any day and snooze: out of sight until the day, then on Today', async () => {
  const { suggestTasks } = await import('../shared/model.ts')
  const { parseOp } = await import('../shared/schema.ts')
  let d = withTask({ title: 'Tax form', status: 'inbox' })
  d = run(d, { type: 'snoozeTask', args: { id: 't', until: '2026-12-08', today: '2026-12-01' } })
  let t = d.tasks[0]
  assert.equal(t.snoozedUntil, '2026-12-08')
  assert.equal(t.plannedFor, '2026-12-08', 'it comes back on Today that day')
  assert.equal(t.status, 'next', 'snoozing sorts it out of the brain dump')
  assert.ok(isSnoozed(t, '2026-12-01'))
  assert.equal(suggestTasks(d, '2026-12-01', null).length, 0, 'never suggested while snoozed')
  assert.ok(!isSnoozed(t, '2026-12-08'), 'back on its day')
  assert.equal(suggestTasks(d, '2026-12-08', null)[0].id, 't')

  // Planning it again (today, tomorrow, unplanned) ends the snooze.
  assert.equal(run(d, { type: 'planForToday', args: { id: 't', today: '2026-12-01' } }).tasks[0].snoozedUntil, null)
  assert.equal(run(d, { type: 'rollOver', args: { id: 't', today: '2026-12-01' } }).tasks[0].snoozedUntil, null)
  assert.equal(run(d, { type: 'unsnoozeTask', args: { id: 't' } }).tasks[0].plannedFor, '2026-12-08', 'showing it now keeps the plan day')
  // A snooze to today or earlier just plans it for today.
  t = run(withTask({ title: 'x' }), { type: 'snoozeTask', args: { id: 't', until: '2026-12-01', today: '2026-12-01' } }).tasks[0]
  assert.equal(t.plannedFor, '2026-12-01')
  assert.equal(t.snoozedUntil, null)

  assert.ok(parseOp({ type: 'snoozeTask', args: { id: 't', until: '2026-12-08', today: '2026-12-01' } }).ok)
  assert.ok(!parseOp({ type: 'snoozeTask', args: { id: 't', until: 'next tuesday', today: '2026-12-01' } }).ok)
  assert.equal(normalize({ tasks: [{ id: 'a', title: 'a', snoozedUntil: 'soon' }], projects: [], notes: [] }).tasks[0].snoozedUntil, null)
})

test('upcoming: day by day, most pressing reason once, repeats projected', () => {
  let d = emptyData()
  const add = (id, draft) => (d = run(d, { type: 'addTask', args: { id, now: 1, draft: { status: 'next', ...draft } } }))
  add('due', { title: 'Rent', due: '2026-12-03', plannedFor: '2026-12-03' })
  add('plan', { title: 'Call mum', plannedFor: '2026-12-02' })
  add('wait', { title: 'Parcel', status: 'waiting', followUp: '2026-12-04' })
  add('weekly', { title: 'Bins', plannedFor: '2026-12-02', repeat: { every: 1, unit: 'week' } })
  add('later', { title: 'Far away', plannedFor: '2027-02-01' })
  add('past', { title: 'Old', plannedFor: '2026-11-20' })
  const days = upcoming(d, '2026-12-01', 14)
  const on = (day) => days.find((x) => x.day === day)?.items.map((i) => `${i.task.id}:${i.kind}${i.projected ? '*' : ''}`) ?? []
  assert.deepEqual(on('2026-12-02').sort(), ['plan:planned', 'weekly:repeat'])
  assert.deepEqual(on('2026-12-03'), ['due:due'], 'due and planned on the same day reads as due, once')
  assert.deepEqual(on('2026-12-04'), ['wait:followUp'])
  assert.deepEqual(on('2026-12-09'), ['weekly:repeat*'])
  assert.equal(on('2026-12-16').length, 0, 'only the next two weeks')
  assert.deepEqual(upcoming(d, '2026-12-01', 21).find((x) => x.day === '2026-12-16')?.items.map((i) => i.task.id), ['weekly'])
  assert.ok(!days.some((x) => x.items.some((i) => ['later', 'past'].includes(i.task.id))))
  assert.deepEqual(days.map((x) => x.day), [...days.map((x) => x.day)].sort(), 'in date order')
})

test('new settings are kept in range', () => {
  const s = (patch) => run(emptyData(), { type: 'updateSettings', args: { patch } }).settings
  assert.equal(s({ blockCalendar: 'yahoo' }).blockCalendar, 'auto')
  assert.equal(s({ blockCalendar: 'outlook' }).blockCalendar, 'outlook')
  assert.equal(s({ timeAnchor: 45 }).timeAnchor, 0)
  assert.equal(s({ timeAnchor: 30 }).timeAnchor, 30)
  assert.equal(s({ anchorFrom: 99 }).anchorFrom, 24)
  assert.equal(emptyData().settings.focusNudge, false, 'cues are off by default')
  assert.equal(emptyData().settings.timeAnchor, 0)
})

test('let go: kept in Recently let go for 30 days, restorable, never re-added', () => {
  const d0 = run(emptyData(),
    { type: 'addTask', args: { id: 't', now: 1, draft: { title: 'Laundry', status: 'next' } } },
    { type: 'addNote', args: { id: 'n', now: 1, note: { title: 'Idea' } } })
  const gone = run(d0, { type: 'deleteTask', args: { id: 't', now: 1000 } }, { type: 'deleteNote', args: { id: 'n', now: 2000 } })
  assert.equal(gone.tasks.length, 0, 'hidden from every list')
  assert.equal(gone.trash.tasks[0].deletedAt, 1000)
  assert.equal(gone.trash.notes[0].id, 'n')
  assert.equal(run(gone, { type: 'addTask', args: { id: 't', now: 1, draft: { title: 'Laundry' } } }).tasks.length, 0, 'a retried add never brings it back')

  const back = run(gone, { type: 'undeleteTask', args: { id: 't' } }, { type: 'undeleteNote', args: { id: 'n' } })
  assert.deepEqual(back.tasks, d0.tasks, 'restored exactly, without its let-go time')
  assert.deepEqual(back.notes, d0.notes)
  assert.equal(back.trash.tasks.length + back.trash.notes.length, 0)

  const withProject = run(emptyData(), { type: 'addProject', args: { id: 'p', now: 1, project: { name: 'Home' } } }, { type: 'addTask', args: { id: 'pt', now: 1, draft: { title: 'In it', projectId: 'p' } } })
  const orphan = run(withProject, { type: 'deleteTask', args: { id: 'pt', now: 5 } }, { type: 'deleteProject', args: { id: 'p' } }, { type: 'undeleteTask', args: { id: 'pt' } })
  assert.equal(orphan.tasks[0].projectId, null, 'its project went while it was away: back without one')
  const undo = run(gone, { type: 'restoreTask', args: { task: d0.tasks[0] } })
  assert.equal(undo.trash.tasks.length, 0, 'Undo takes it out of the trash too')

  assert.equal(run(d0, { type: 'deleteTask', args: { id: 't', forever: true } }).trash.tasks.length, 0, 'forever skips the trash')
  assert.equal(run(d0, { type: 'deleteTask', args: { id: 't' } }).trash.tasks.length, 0, 'older clients without a time still delete')

  const purged = run(gone, { type: 'purgeTrash', args: { before: 1500 } })
  assert.equal(purged.trash.tasks.length, 0, 'older than the cut-off: gone')
  assert.equal(purged.trash.notes.length, 1, 'newer: kept')
  assert.equal(run(purged, { type: 'purgeTrash', args: { before: 1500 } }), purged, 'nothing to clear is a no-op')
  assert.equal(run(gone, { type: 'purgeTrash', args: { ids: ['n'] } }).trash.notes.length, 0, 'clear one away now')

  const n = normalize({ tasks: [], projects: [], notes: [], trash: { tasks: [{ id: 'x', title: 'y', deletedAt: 5 }, { id: 'z', title: 'no time' }], notes: 'junk' } })
  assert.equal(n.trash.tasks.length, 1)
  assert.equal(n.trash.tasks[0].status, 'next', 'trashed tasks are normalized too')
  assert.deepEqual(n.trash.notes, [])
})

test('a let-go project can come back with its tasks', () => {
  const add = (id) => ({ type: 'addProject', args: { id, now: 1, project: { name: id } } })
  const task = (id) => ({ type: 'addTask', args: { id, now: 1, draft: { title: id, projectId: 'p' } } })
  const d0 = run(emptyData(), add('p'), add('q'), task('a'), task('b'))
  const gone = run(d0, { type: 'deleteProject', args: { id: 'p', now: 1000 } })
  assert.deepEqual(gone.projects.map((p) => p.id), ['q'])
  assert.ok(gone.tasks.every((t) => t.projectId === null), 'its tasks stay')
  assert.equal(run(gone, add('p')).projects.length, 1, 'a retried add never brings it back')

  const back = run(gone, { type: 'updateTask', args: { id: 'b', patch: { projectId: 'q' } } }, { type: 'undeleteProject', args: { id: 'p' } })
  assert.deepEqual(back.projects.find((p) => p.id === 'p'), d0.projects[0], 'restored exactly')
  assert.equal(back.tasks.find((t) => t.id === 'a').projectId, 'p')
  assert.equal(back.tasks.find((t) => t.id === 'b').projectId, 'q', 'moved since: stays put')
  assert.equal(back.trash.projects.length, 0)

  const undo = run(gone, { type: 'restoreProject', args: { project: d0.projects[0], taskIds: ['a', 'b'] } })
  assert.equal(undo.trash.projects.length, 0, 'Undo takes it out of the trash too')
  assert.equal(run(gone, { type: 'purgeTrash', args: { before: 1500 } }).trash.projects.length, 0)
  assert.deepEqual(normalize(gone).trash.projects, gone.trash.projects, 'survives export and import')
  const both = run(gone, { type: 'deleteTask', args: { id: 'a', now: 1100 } }, { type: 'undeleteProject', args: { id: 'p' } }, { type: 'undeleteTask', args: { id: 'a' } })
  assert.equal(both.tasks.find((t) => t.id === 'a').projectId, 'p', 'project first, then its task: still linked')
  const sameId = run(d0, { type: 'addTask', args: { id: 'q', now: 1, draft: { title: 'shares an id' } } }, { type: 'deleteTask', args: { id: 'q', now: 9 } })
  assert.equal(normalize(sameId).trash.tasks.length, 1, 'a live project never hides a let-go task with the same id')
  const { projects: _p, ...older } = gone.trash
  assert.equal(run({ ...d0, trash: older }, { type: 'deleteProject', args: { id: 'p', now: 5 } }).trash.projects.length, 1, 'data from before projects were kept')
})

test('focus timer: shared ops agree on every device', () => {
  const M = 60_000
  const T = 1_800_000_000_000
  let d = run(emptyData(), { type: 'setFocusTask', args: { taskId: 't' } })
  assert.equal(d.focus.taskId, 't', 'a task can be chosen before starting')
  d = run(d, { type: 'startFocus', args: { phase: 'focus', minutes: 20, now: T, blockId: 'b1' } })
  assert.deepEqual([d.focus.phase, d.focus.endsAt, d.focus.blockId, d.focus.runStart], ['focus', T + 20 * M, 'b1', T])
  assert.equal(run(d, { type: 'startFocus', args: { phase: 'focus', minutes: 20, now: T + 5, blockId: 'b1' } }), d, 'starting the same block twice is one start')
  assert.equal(run(d, { type: 'setFocusTask', args: { taskId: 'x' } }).focus.taskId, 't', 'a running block keeps its task')

  d = run(d, { type: 'pauseFocus', args: { now: T + 5 * M } })
  assert.deepEqual([d.focus.endsAt, d.focus.pausedLeft], [null, 15 * M])
  d = run(d, { type: 'resumeFocus', args: { now: T + 6 * M } }, { type: 'extendFocus', args: { minutes: 5 } })
  assert.equal(d.focus.endsAt, T + 26 * M)
  assert.equal(d.focus.runStart, T, 'a short pause keeps the run going')

  assert.equal(run(d, { type: 'finishFocus', args: { endsAt: T + 21 * M, now: T + 21 * M } }), d, 'an end time that was extended since is not a finish')
  const done = run(d, { type: 'finishFocus', args: { endsAt: T + 26 * M, now: T + 26 * M } })
  assert.equal(done.focus.phase, 'idle')
  assert.deepEqual(done.focus.ended, { phase: 'focus', at: T + 26 * M }, 'remembers what ended, for the other devices')
  const late = run(d, { type: 'finishFocus', args: { endsAt: T + 26 * M, now: T + 300 * M } })
  assert.equal(late.focus.lastFocusAt, T + 26 * M, 'noticed hours later, it still ended when its time ran out')
  assert.equal(run(late, { type: 'startFocus', args: { phase: 'focus', minutes: 10, now: T + 302 * M, blockId: 'bL' } }).focus.runStart, T + 302 * M, 'so a block much later starts a new run')
  assert.equal(run(d, { type: 'stopFocus', args: { now: T + 300 * M } }).focus.lastFocusAt, T + 26 * M, 'stopped after it ran out: same')
  assert.equal(done.focus.taskId, 't', 'the task stays chosen for the next block')
  assert.equal(run(done, { type: 'finishFocus', args: { endsAt: T + 26 * M, now: T + 26 * M } }), done, 'two devices finishing is one finish')

  const next = run(done, { type: 'startFocus', args: { phase: 'focus', minutes: 10, now: T + 30 * M, blockId: 'b2' } })
  assert.equal(next.focus.runStart, T, 'a block soon after the last one continues the run')
  const later = run(done, { type: 'startFocus', args: { phase: 'focus', minutes: 10, now: T + 60 * M, blockId: 'b3' } })
  assert.equal(later.focus.runStart, T + 60 * M, 'after a real break a new run begins')
  const brk = run(next, { type: 'stopFocus', args: { now: T + 31 * M } }, { type: 'startFocus', args: { phase: 'break', minutes: 5, now: T + 31 * M } })
  assert.deepEqual([brk.focus.phase, brk.focus.blockId], ['break', 'b2'])

  assert.equal(normalize({ tasks: [], projects: [], notes: [], focus: { phase: 'focus', endsAt: 'soon' } }).focus.phase, 'idle', 'a broken timer from a backup is idle')
  assert.equal(normalize({ tasks: [], projects: [], notes: [] }).focus.phase, 'idle')
})

test('shared from another app: straight into the brain dump, link kept in the notes', async () => {
  const { sharedDraft } = await import('../shared/model.ts')
  assert.deepEqual(sharedDraft({ title: 'A good article', url: 'https://ex.com/a' }), { title: 'A good article', status: 'inbox', notes: 'https://ex.com/a' })
  assert.deepEqual(sharedDraft({ text: 'Read this later https://ex.com/b' }), { title: 'Read this later', status: 'inbox', notes: 'https://ex.com/b' }, 'a link inside the text is found')
  assert.deepEqual(sharedDraft({ text: 'https://ex.com/c' }), { title: 'https://ex.com/c', status: 'inbox', notes: '' }, 'just a link is its own title')
  assert.deepEqual(sharedDraft({ text: 'Milk\nEggs' }), { title: 'Milk', status: 'inbox', notes: 'Eggs' })
  assert.equal(sharedDraft({ title: ' ', text: '' }), null, 'nothing shared, nothing added')
  const long = 'word '.repeat(200).trim()
  const d = sharedDraft({ text: long })
  assert.ok(d.title.length <= 300 && d.title.endsWith('…'))
  assert.equal(d.notes, long, 'a shortened title keeps the whole text in the notes')
})
