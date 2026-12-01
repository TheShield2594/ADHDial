// Connected apps: the response normalizers (shapes taken from the Gmail, Microsoft Graph,
// Todoist and Google Tasks APIs, wrapped the way Composio nests them) and the model ops.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'tsx/esm/api'

register()
const { keyProblem, normalizeGmail, normalizeOutlookMail, normalizeOutlookEvents, normalizeMsTodo, normalizeTodoist, normalizeGoogleTasks } = await import('../server/composio.ts')
const { emptyData, applyOp, freshExternal, externalDraft, normalize } = await import('../shared/model.ts')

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

  const todos = normalizeMsTodo({ value: [{ id: 'T1', title: 'Renew passport', status: 'notStarted', dueDateTime: { dateTime: '2026-12-05T00:00:00.0000000', timeZone: 'UTC' } }, { id: 'T2', title: 'Old', status: 'completed' }] }, 'Tasks')
  assert.deepEqual(todos.map((t) => [t.key, t.appName, t.detail, t.due]), [['outlook:todo-T1', 'Microsoft To Do', 'Tasks', '2026-12-05']])
})

test('todoist and google tasks: open tasks only, with due dates', () => {
  const td = normalizeTodoist({ results: [{ id: '81', content: 'Call dentist', project_id: 'p', checked: false, due: { date: '2026-12-01', string: 'today' } }, { id: '82', content: 'Done one', project_id: 'p', checked: true }], next_cursor: null })
  assert.deepEqual(td.map((t) => [t.key, t.due, t.link]), [['todoist:81', '2026-12-01', 'https://app.todoist.com/app/task/81']])

  const gt = normalizeGoogleTasks({ tasks: [{ id: 'g1', title: 'Water plants', status: 'needsAction', due: '2026-12-03T00:00:00.000Z', task_list_title: 'Home' }, { id: 'g2', title: 'Finished', status: 'completed' }, { id: 'g3', title: ' ', status: 'needsAction' }] })
  assert.deepEqual(gt.map((t) => [t.key, t.detail, t.due]), [['googletasks:g1', 'Home', '2026-12-03']])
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
  assert.deepEqual(back.tasks[0].source, { app: 'gmail', id: 't1', link: item.link })
  assert.deepEqual(back.hiddenExternal, ['todoist:81'])
  // Data saved before this feature has neither field.
  const old = normalize({ tasks: [{ id: 'x', title: 'Old task' }], projects: [], notes: [] })
  assert.equal(old.tasks[0].source, null)
  assert.deepEqual(old.hiddenExternal, [])
})
