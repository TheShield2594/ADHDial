// Connected apps: the response normalizers (shapes taken from the Gmail, Microsoft Graph,
// Todoist and Google Tasks APIs, wrapped the way Composio nests them) and the model ops.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'tsx/esm/api'

register()
const { keyProblem, normalizeGmail, normalizeOutlookMail, normalizeOutlookEvents, normalizeMsTodo, normalizeTodoist, normalizeGoogleTasks } = await import('../server/composio.ts')
const { emptyData, applyOp, freshExternal, externalDraft, normalize } = await import('../shared/model.ts')
const { plan, settle, touchesSynced } = await import('../server/sync.ts')

test('only a project key is accepted, and the wrong kind is explained', () => {
  assert.equal(keyProblem('ak_abc'), null)
  assert.equal(keyProblem(undefined), null)
  assert.match(keyProblem('ck_abc'), /consumer key.*ak_/)
  assert.match(keyProblem(' uak_abc '), /user key/)
})

test('gmail: starred messages become mail items keyed by thread', () => {
  const items = normalizeGmail({
    messages: [
      { messageId: 'm1', threadId: 't1', subject: 'Invoice', sender: '"Ada Lovelace" <ada@example.com>', labelIds: ['STARRED'] },
      { messageId: 'm2', threadId: 't1', subject: 'Re: Invoice', sender: 'ada@example.com' },
      { messageId: 'm3', threadId: 't3', subject: '', sender: 'Bob <bob@example.com>' },
    ],
    nextPageToken: '',
  })
  assert.deepEqual(items.map((i) => i.key), ['gmail:t1', 'gmail:t3'])
  assert.equal(items[1].title, '(no subject)')
  assert.equal(items[1].detail, 'Bob')
  assert.match(items[0].link, /^https:\/\/mail\.google\.com\/.*t1$/)
})

test('outlook: flagged mail, events in UTC, and To Do tasks', () => {
  const mail = normalizeOutlookMail({
    response_data: {
      value: [
        { id: 'A1', subject: 'Budget', from: { emailAddress: { name: 'Sam', address: 'sam@example.com' } }, receivedDateTime: '2026-12-01T09:00:00Z', webLink: 'https://outlook.office.com/x', flag: { flagStatus: 'flagged' } },
        { id: 'A2', subject: 'Newsletter', from: { emailAddress: { address: 'n@example.com' } }, receivedDateTime: '2026-12-01T10:00:00Z', flag: { flagStatus: 'notFlagged' } },
      ],
    },
  })
  assert.equal(mail.length, 2)
  assert.deepEqual(mail.filter((m) => m.flagged !== false).map((m) => [m.key, m.detail]), [['outlook:A1', 'Sam']])

  const events = normalizeOutlookEvents({
    value: [
      { id: 'E1', subject: 'Standup', start: { dateTime: '2026-12-01T14:00:00.0000000', timeZone: 'UTC' }, end: { dateTime: '2026-12-01T14:30:00.0000000', timeZone: 'UTC' }, isAllDay: false, location: { displayName: 'Room 2' } },
      { id: 'E2', subject: 'Holiday', start: { dateTime: '2026-12-02T00:00:00.0000000', timeZone: 'UTC' }, end: { dateTime: '2026-12-03T00:00:00.0000000', timeZone: 'UTC' }, isAllDay: true },
      { id: 'E3', subject: 'Gone', isCancelled: true, start: { dateTime: '2026-12-01T15:00:00.0000000' }, end: { dateTime: '2026-12-01T16:00:00.0000000' } },
    ],
  })
  assert.deepEqual(events.map((e) => [e.title, e.start, e.end, e.allDay]), [
    ['Standup', '2026-12-01T14:00:00.000Z', '2026-12-01T14:30:00.000Z', false],
    ['Holiday', '2026-12-02T00:00:00', '2026-12-03T00:00:00', true],
  ])
  assert.equal(events[0].location, 'Room 2')

  const todos = normalizeMsTodo({ value: [{ id: 'T1', title: 'Renew passport', status: 'notStarted', dueDateTime: { dateTime: '2026-12-05T00:00:00.0000000', timeZone: 'UTC' } }, { id: 'T2', title: 'Old', status: 'completed' }] }, 'Tasks', 'L1')
  assert.deepEqual(todos.map((t) => [t.key, t.appName, t.detail, t.due, t.list]), [['mstodo:T1', 'Microsoft To Do', 'Tasks', '2026-12-05', 'L1']])
})

test('todoist and google tasks: open tasks only, with due dates', () => {
  const td = normalizeTodoist({ results: [{ id: '81', content: 'Call dentist', project_id: 'p', checked: false, due: { date: '2026-12-01', string: 'today' } }, { id: '82', content: 'Done one', project_id: 'p', checked: true }], next_cursor: null })
  assert.deepEqual(td.map((t) => [t.key, t.due, t.link]), [['todoist:81', '2026-12-01', 'https://app.todoist.com/app/task/81']])

  const gt = normalizeGoogleTasks({ tasks: [{ id: 'g1', title: 'Water plants', status: 'needsAction', due: '2026-12-03T00:00:00.000Z', task_list_title: 'Home', task_list_id: 'GL' }, { id: 'g2', title: 'Finished', status: 'completed' }, { id: 'g3', title: ' ', status: 'needsAction' }] })
  assert.deepEqual(gt.map((t) => [t.key, t.detail, t.due, t.list]), [['googletasks:g1', 'Home', '2026-12-03', 'GL']])
})

test('keeping an item adds it once; dismissing hides it; both survive an export round-trip', () => {
  const item = { key: 'gmail:t1', app: 'gmail', appName: 'Gmail', kind: 'mail', id: 't1', title: 'Invoice', detail: 'Ada', link: 'https://mail.google.com/mail/#all/t1' }
  const other = { key: 'todoist:81', app: 'todoist', appName: 'Todoist', kind: 'task', id: '81', title: 'Call dentist', due: '2026-12-01' }
  let d = emptyData()
  assert.equal(freshExternal(d, [item, other]).length, 2)
  d = applyOp(d, { type: 'addTask', args: { id: 'a', now: 1, draft: externalDraft(item) } })
  d = applyOp(d, { type: 'addTask', args: { id: 'b', now: 2, draft: externalDraft(item) } })
  assert.equal(d.tasks.length, 1)
  assert.equal(d.tasks[0].status, 'inbox')
  assert.equal(d.tasks[0].title, 'Reply: Invoice')
  d = applyOp(d, { type: 'hideExternal', args: { key: other.key } })
  d = applyOp(d, { type: 'hideExternal', args: { key: other.key } })
  assert.deepEqual(d.hiddenExternal, ['todoist:81'])
  assert.equal(freshExternal(d, [item, other]).length, 0)
  const back = normalize(JSON.parse(JSON.stringify(d)))
  assert.deepEqual(back.tasks[0].source, { app: 'gmail', id: 't1', link: item.link, kind: 'mail' })
  assert.deepEqual(back.hiddenExternal, ['todoist:81'])
  // Data saved before this feature has neither field.
  const old = normalize({ tasks: [{ id: 'x', title: 'Old task' }], projects: [], notes: [] })
  assert.equal(old.tasks[0].source, null)
  assert.deepEqual(old.hiddenExternal, [])
})

/* ───────────── two-way task sync ───────────── */

const ext = (id, title, extra = {}) => ({ key: `todoist:${id}`, app: 'todoist', appName: 'Todoist', kind: 'task', id, title, ...extra })
const listing = (items, complete = true) => [{ app: 'todoist', complete, items }]
const run = (d, l) => {
  let n = 0
  const p = plan(d, l, () => `new-${++n}`, 1000)
  return { d: p.ops.reduce(applyOp, d), ...p }
}
const byTitle = (d, title) => d.tasks.find((t) => t.title === title)

test('sync: tasks come in on their own, once, and stay out after being let go', () => {
  let r = run(emptyData(), listing([ext('1', 'Call dentist', { due: '2026-12-01' }), ext('2', 'Buy milk')]))
  assert.deepEqual(r.d.tasks.map((t) => [t.title, t.status, t.due, t.source.kind]).sort(), [['Buy milk', 'inbox', null, 'task'], ['Call dentist', 'inbox', '2026-12-01', 'task']])
  assert.equal(r.pushes.length, 0)
  const again = run(r.d, listing([ext('1', 'Call dentist', { due: '2026-12-01' }), ext('2', 'Buy milk')]))
  assert.equal(again.ops.length, 0, 'a second sync changes nothing')
  // "Let it go" here does not delete there, and it is not brought back.
  const d = applyOp(r.d, { type: 'deleteTask', args: { id: byTitle(r.d, 'Buy milk').id } })
  assert.deepEqual(d.hiddenExternal, ['todoist:2'])
  assert.equal(run(d, listing([ext('1', 'Call dentist', { due: '2026-12-01' }), ext('2', 'Buy milk')])).ops.length, 0)
})

test('sync: done here → done there; done there → done here', () => {
  let { d } = run(emptyData(), listing([ext('1', 'Call dentist'), ext('2', 'Buy milk')]))
  const dentist = byTitle(d, 'Call dentist').id
  assert.equal(touchesSynced(d, [{ type: 'completeTask', args: { id: dentist, now: 5 } }]), true)
  d = applyOp(d, { type: 'completeTask', args: { id: dentist, now: 5 } })
  // Todoist still lists it as open, and "Buy milk" has disappeared from Todoist.
  const r = run(d, listing([ext('1', 'Call dentist')]))
  assert.deepEqual(r.pushes.map((p) => [p.source.id, p.to]), [['1', 'done']])
  assert.equal(byTitle(r.d, 'Buy milk').status, 'done', 'finished in Todoist, so finished here')
  // A failed push leaves things as they were, so the next sync tries again.
  assert.equal(settle(r.d, [{ push: r.pushes[0], ok: false }]).length, 0)
  const settled = settle(r.d, [{ push: r.pushes[0], ok: true }]).reduce(applyOp, r.d)
  assert.equal(byTitle(settled, 'Call dentist').source.closed, true)
  assert.equal(run(settled, listing([])).ops.length, 0, 'both sides agree; nothing left to do')
})

test('sync: an incomplete or missing listing never completes anything', () => {
  const { d } = run(emptyData(), listing([ext('1', 'Call dentist')]))
  assert.equal(run(d, listing([], false)).ops.length, 0, 'listing was cut short')
  assert.equal(run(d, []).ops.length, 0, 'the app could not be reached')
  assert.equal(byTitle(d, 'Call dentist').status, 'inbox')
})

test('sync: reopening follows in both directions', () => {
  let { d } = run(emptyData(), listing([ext('1', 'Call dentist')]))
  d = run(d, listing([])).d // completed in Todoist
  const id = byTitle(d, 'Call dentist').id
  assert.equal(byTitle(d, 'Call dentist').status, 'done')
  // Reopened in Todoist → open again here.
  const back = run(d, listing([ext('1', 'Call dentist')])).d
  assert.equal(byTitle(back, 'Call dentist').status, 'next')
  assert.equal(byTitle(back, 'Call dentist').source.closed, false)
  // Reopened here → ask the app to reopen; if it can't, the task carries on here by itself.
  const here = applyOp(d, { type: 'reopenTask', args: { id } })
  const r = run(here, listing([]))
  assert.deepEqual(r.pushes.map((p) => p.to), ['open'])
  assert.equal(byTitle(r.d, 'Call dentist').status, 'next', 'not completed again behind their back')
  const detached = settle(r.d, [{ push: r.pushes[0], ok: 'unsupported' }]).reduce(applyOp, r.d)
  assert.equal(byTitle(detached, 'Call dentist').source, null)
})

test('sync: a rename or new date in the app follows, but not over an edit made here', () => {
  let { d } = run(emptyData(), listing([ext('1', 'Call dentist', { due: '2026-12-01' })]))
  const id = d.tasks[0].id
  d = run(d, listing([ext('1', 'Call the dentist', { due: '2026-12-03' })])).d
  assert.deepEqual([d.tasks[0].title, d.tasks[0].due], ['Call the dentist', '2026-12-03'])
  d = applyOp(d, { type: 'updateTask', args: { id, patch: { title: 'Ring dentist (ask about crown)' } } })
  d = run(d, listing([ext('1', 'Dentist', { due: '2026-12-04' })])).d
  assert.deepEqual([d.tasks[0].title, d.tasks[0].due], ['Ring dentist (ask about crown)', '2026-12-04'], 'their wording stays; the new date follows')
  // Kept mail is never treated as a synced task.
  const mail = applyOp(emptyData(), { type: 'addTask', args: { id: 'm', now: 1, draft: externalDraft({ key: 'gmail:t1', app: 'gmail', appName: 'Gmail', kind: 'mail', id: 't1', title: 'Invoice' }) } })
  assert.equal(plan(mail, [{ app: 'gmail', complete: true, items: [] }], () => 'x', 1).ops.length, 0)
})
