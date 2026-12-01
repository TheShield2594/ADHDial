// The pure model: queueing edits for sync, repeating tasks and undo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'tsx/esm/api'

register()
const { applyOp, emptyData, enqueueOp, nextOccurrence, normalize, repeatLabel, takeBatch } = await import('../shared/model.ts')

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
