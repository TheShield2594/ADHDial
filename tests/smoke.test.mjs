// End-to-end smoke test: boots the real server on a temp database and exercises
// first-run setup, invites, per-user isolation, API tokens and MCP.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const PORT = 18000 + Math.floor(Math.random() * 1000)
const B = `http://127.0.0.1:${PORT}`
const dir = mkdtempSync(path.join(tmpdir(), 'adhdial-'))
let server

function agent() {
  let cookie = ''
  return async (p, { method = 'GET', body, headers = {} } = {}) => {
    const r = await fetch(B + p, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers }, body: body && JSON.stringify(body) })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0]
    return { status: r.status, body: await r.json().catch(() => null) }
  }
}
const mcp = async (token) => {
  const c = new Client({ name: 'smoke', version: '1' })
  await c.connect(new StreamableHTTPClientTransport(new URL(`${B}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }))
  return c
}

before(async () => {
  server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', 'tsx', 'server/index.ts'], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: dir, ADHDIAL_SETUP_CODE: 'smoke-code', },
    stdio: 'inherit',
  })
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${B}/api/health`)).ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 250))
  }
  throw new Error('server did not start')
})
after(async () => {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM')
    await new Promise((r) => server.once('exit', r))
  }
  rmSync(dir, { recursive: true, force: true })
})

test('accounts, isolation, tokens and MCP', async () => {
  const a = agent(), b = agent(), anon = agent()
  assert.equal((await anon('/api/health')).body.needsSetup, true)
  assert.equal((await anon('/api/state')).status, 401)
  assert.equal((await anon('/api/auth/setup', { method: 'POST', body: { email: 'a@x.com', password: 'password123', code: 'wrong' } })).status, 400)
  assert.equal((await a('/api/auth/setup', { method: 'POST', body: { name: 'A', email: 'a@x.com', password: 'password123', code: 'smoke-code' } })).body.user.role, 'admin')
  assert.equal((await anon('/api/auth/register', { method: 'POST', body: { email: 'b@x.com', password: 'password123' } })).status, 403, 'invite required')

  const code = (await a('/api/admin/invites', { method: 'POST', body: {} })).body.url.split('/invite/')[1]
  assert.equal((await b('/api/auth/register', { method: 'POST', body: { name: 'B', email: 'b@x.com', password: 'password123', invite: code } })).status, 200)
  assert.equal((await b('/api/admin/users')).status, 403, 'members cannot administer')

  // each account only sees and changes its own data
  await a('/api/ops', { method: 'POST', body: { ops: [{ type: 'addTask', args: { id: 'same-id', now: 1, draft: { title: 'A secret' } } }] } })
  await b('/api/ops', { method: 'POST', body: { ops: [{ type: 'addTask', args: { id: 'same-id', now: 1, draft: { title: 'B task' } } }] } })
  assert.equal((await a('/api/state')).body.data.tasks.find((t) => t.id === 'same-id').title, 'A secret')
  assert.ok(!(await b('/api/state')).body.data.tasks.some((t) => t.title === 'A secret'))
  assert.equal((await b('/api/ops', { method: 'POST', body: { ops: [{ type: 'nope', args: {} }] } })).status, 400)
  assert.equal((await b('/api/ops', { method: 'POST', headers: { origin: 'https://evil.example' }, body: { ops: [] } })).status, 403, 'CSRF blocked')

  // MCP with personal tokens is scoped per account
  const ta = (await a('/api/tokens', { method: 'POST', body: { name: 'Grok' } })).body.token
  const ca = await mcp(ta)
  const names = (await ca.listTools()).tools.map((t) => t.name)
  for (const n of ['get_today', 'brain_dump', 'suggest_next', 'break_down_task', 'schedule_time_block']) assert.ok(names.includes(n), n)
  await ca.callTool({ name: 'brain_dump', arguments: { items: ['From Grok'] } })
  assert.ok((await a('/api/state')).body.data.tasks.some((t) => t.title === 'From Grok'))
  assert.ok(!(await b('/api/state')).body.data.tasks.some((t) => t.title === 'From Grok'))
  const today = JSON.parse((await ca.callTool({ name: 'get_today', arguments: {} })).content[0].text)
  assert.ok(today.date)
  await ca.close()

  const tok = (await a('/api/tokens')).body.tokens[0]
  await a(`/api/tokens/${tok.id}`, { method: 'DELETE' })
  const res = await fetch(`${B}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${ta}` }, body: '{}' })
  assert.equal(res.status, 401, 'revoked token rejected')

  await a('/api/auth/logout', { method: 'POST' })
  assert.equal((await a('/api/state')).status, 401)
})

test('review regressions: idempotent retries, bad input, ambiguity', async () => {
  const u = agent()
  const login = await u('/api/auth/login', { method: 'POST', body: { email: 'b@x.com', password: 'password123' } })
  assert.equal(login.status, 200)

  // A retried batch (same ids) must not double-count focus time or duplicate tasks.
  const batch = { ops: [
    { type: 'addTask', args: { id: 'retry-1', now: 1, draft: { title: 'Retry me' } } },
    { type: 'logFocus', args: { id: 'block-1', taskId: 'retry-1', minutes: 20, now: 1 } },
  ] }
  await u('/api/ops', { method: 'POST', body: batch })
  const after = (await u('/api/ops', { method: 'POST', body: batch })).body.data
  assert.equal(after.tasks.filter((t) => t.id === 'retry-1').length, 1)
  assert.equal(after.tasks.find((t) => t.id === 'retry-1').spent, 20)
  assert.equal(after.focusLog.filter((f) => f.id === 'block-1').length, 1)

  // Unparseable Origin is treated as cross-site (403), not a server error.
  assert.equal((await u('/api/ops', { method: 'POST', headers: { origin: 'null' }, body: { ops: [] } })).status, 403)

  // An invalid timezone is sanitised instead of breaking "today".
  const s2 = (await u('/api/ops', { method: 'POST', body: { ops: [{ type: 'updateSettings', args: { patch: { timezone: 'Mars/Olympus' } } }] } })).body.data
  assert.equal(s2.settings.timezone, 'UTC')

  const tok = (await u('/api/tokens', { method: 'POST', body: { name: 't' } })).body.token
  const c = await mcp(tok)
  const call = async (name, args) => c.callTool({ name, arguments: args })
  assert.ok(JSON.parse((await call('get_today', {})).content[0].text).date)

  // Ambiguous note titles are refused rather than guessed (and nothing is overwritten or duplicated).
  await call('write_note', { title: 'Meeting Mon', body: 'one', mode: 'create' })
  await call('write_note', { title: 'Meeting Tue', body: 'two', mode: 'create' })
  const amb = await call('write_note', { title: 'Meeting', body: 'oops', mode: 'replace' })
  assert.ok(amb.isError && /several notes/.test(amb.content[0].text))
  const notes = (await u('/api/state')).body.data.notes
  assert.equal(notes.filter((n) => n.title.startsWith('Meeting')).length, 2)
  assert.ok(notes.every((n) => n.body !== 'oops'))

  // Reopening a finished task clears its completion.
  await call('complete_task', { task: 'Retry me' })
  await call('update_task', { task: 'Retry me', status: 'doing' })
  const reopened = (await u('/api/state')).body.data.tasks.find((t) => t.id === 'retry-1')
  assert.equal(reopened.status, 'doing')
  assert.equal(reopened.doneAt, null)

  // Impossible times and dates are rejected before anything touches the calendar.
  const bad = await call('schedule_time_block', { task: 'Retry me', start: '25:99' })
  assert.match(bad.content[0].text, /isn't a valid time/)
  const badDate = await call('schedule_time_block', { task: 'Retry me', start: '2026-02-31 10:00' })
  assert.match(badDate.content[0].text, /isn't a real date/)
  await c.close()
})

test('connected apps: safe without a key, and kept/dismissed items persist', async () => {
  const u = agent()
  // Reuse the admin from the first test.
  assert.equal((await u('/api/auth/login', { method: 'POST', body: { email: 'a@x.com', password: 'password123' } })).status, 200)
  assert.deepEqual((await u('/api/external')).body, { available: false, items: [], errors: [] })
  assert.equal((await u('/api/integrations')).body.composio.configured, false)
  assert.equal((await u('/api/integrations/not-an-app/connect', { method: 'POST' })).status, 404)
  assert.equal((await u('/api/integrations/gmail/connect', { method: 'POST' })).status, 400, 'no Composio key on this server')

  const source = { app: 'gmail', id: 't1', link: 'https://mail.google.com/mail/#all/t1' }
  const ops = [
    { type: 'addTask', args: { id: 'kept-1', now: 5, draft: { title: 'Reply: Invoice', status: 'inbox', source } } },
    { type: 'addTask', args: { id: 'kept-2', now: 6, draft: { title: 'Reply: Invoice', status: 'inbox', source } } },
    { type: 'hideExternal', args: { key: 'todoist:81' } },
  ]
  const d = (await u('/api/ops', { method: 'POST', body: { ops } })).body.data
  assert.deepEqual(d.tasks.filter((t) => t.source).map((t) => t.id), ['kept-1'], 'the same email is only kept once')
  assert.deepEqual(d.hiddenExternal, ['todoist:81'])
  // And it really reached the database, not just the in-memory copy.
  const sql = new DatabaseSync(path.join(dir, 'adhdial.db'), { readOnly: true })
  assert.deepEqual(JSON.parse(sql.prepare("SELECT source FROM tasks WHERE id = 'kept-1'").get().source), source)
  assert.equal(sql.prepare("SELECT count(*) AS n FROM user_state WHERE hidden_external = '[\"todoist:81\"]'").get().n, 1)
  sql.close()
})

test('repeating tasks: created over MCP, stored in the database, next copy on completion', async () => {
  const u = agent()
  assert.equal((await u('/api/auth/login', { method: 'POST', body: { email: 'a@x.com', password: 'password123' } })).status, 200)
  const c = await mcp((await u('/api/tokens', { method: 'POST', body: { name: 'r' } })).body.token)
  const created = JSON.parse((await c.callTool({ name: 'add_task', arguments: { title: 'Take meds', repeat: { unit: 'day' }, today: true } })).content[0].text).created
  assert.equal(created.repeats, 'Every day')
  const done = await c.callTool({ name: 'complete_task', arguments: { task: 'Take meds' } })
  assert.match(done.content[0].text, /next one is planned for/)
  await c.close()

  const tasks = (await u('/api/state')).body.data.tasks.filter((t) => t.title === 'Take meds')
  assert.equal(tasks.length, 2)
  const open = tasks.find((t) => t.status !== 'done')
  const sql = new DatabaseSync(path.join(dir, 'adhdial.db'), { readOnly: true })
  assert.deepEqual(JSON.parse(sql.prepare('SELECT repeat FROM tasks WHERE id = ?').get(open.id).repeat), { every: 1, unit: 'day' })
  sql.close()

  // Setting a repeat while completing over MCP creates the next copy straight away.
  const c2 = await mcp((await u('/api/tokens', { method: 'POST', body: { name: 'r2' } })).body.token)
  await c2.callTool({ name: 'add_task', arguments: { title: 'Bins out' } })
  const res = await c2.callTool({ name: 'update_task', arguments: { task: 'Bins out', status: 'done', repeat: { unit: 'week' } } })
  assert.ok(!res.isError, res.content[0].text)
  await c2.close()
  assert.equal((await u('/api/state')).body.data.tasks.filter((t) => t.title === 'Bins out' && t.status === 'next').length, 1)

  // A batch the server refuses is answered with 400, so the client can split it; an oversized body gets 413.
  assert.equal((await u('/api/ops', { method: 'POST', body: { ops: Array.from({ length: 501 }, () => ({ type: 'unplan', args: { id: 'x' } })) } })).status, 400)
  assert.equal((await u('/api/ops', { method: 'POST', body: { ops: [{ type: 'saveShutdown', args: { day: '2026-01-01', text: 'x'.repeat(11 * 1024 * 1024) } }] } })).status, 413)
})

test('issue fixes: op validation, quiet no-ops, invite emails, day start, carries', async () => {
  const a = agent()
  assert.equal((await a('/api/auth/login', { method: 'POST', body: { email: 'a@x.com', password: 'password123' } })).status, 200)
  const ops = (...list) => a('/api/ops', { method: 'POST', body: { ops: list } })

  // A malformed patch is refused whole, and nothing in memory or on disk changes.
  await ops({ type: 'addTask', args: { id: 'v1', now: 1, draft: { title: 'Valid' } } })
  const before = (await a('/api/state')).body
  const r = await ops({ type: 'updateTask', args: { id: 'v1', patch: { title: 'ok' } } }, { type: 'updateTask', args: { id: 'v1', patch: { steps: null } } })
  assert.equal(r.status, 400)
  assert.match(r.body.error, /steps/)
  const st = (await a('/api/state')).body
  assert.equal(st.version, before.version)
  assert.equal(st.data.tasks.find((t) => t.id === 'v1').title, 'Valid')

  // A batch that changes nothing keeps the version, so other devices don't refetch.
  const v = (await ops({ type: 'addTask', args: { id: 'v1', now: 1, draft: { title: 'Valid' } } })).body.version
  assert.equal(v, before.version)
  assert.equal((await a(`/api/state?since=${v}`)).status, 204)
  assert.equal((await ops({ type: 'updateTask', args: { id: 'v1', patch: { title: 'Changed' } } })).body.version, v + 1)

  // An invite made out to an email only works for that email.
  const code = (await a('/api/admin/invites', { method: 'POST', body: { email: 'c@x.com' } })).body.url.split('/invite/')[1]
  const c = agent()
  const wrong = await c('/api/auth/register', { method: 'POST', body: { email: 'other@x.com', password: 'password123', invite: code } })
  assert.equal(wrong.status, 403)
  assert.equal((await c('/api/auth/register', { method: 'POST', body: { email: 'C@x.com', password: 'password123', invite: code } })).status, 200)

  // The session cookie is only re-sent when its expiry slides, not on every request.
  const raw = await fetch(`${B}/api/state`, { headers: { cookie: `adhdial_sid=${(await signIn('a@x.com')).sid}` } })
  assert.equal(raw.status, 200)
  assert.equal(raw.headers.get('set-cookie'), null)

  // Day start is stored and validated; carries survive the database round trip.
  assert.equal((await ops({ type: 'updateSettings', args: { patch: { dayStartsAt: 'late' } } })).status, 400)
  assert.equal((await ops({ type: 'updateSettings', args: { patch: { dayStartsAt: 5 } } })).body.data.settings.dayStartsAt, 5)
  const d = (await ops(
    { type: 'addTask', args: { id: 'old', now: 1, draft: { title: 'Old plan', status: 'next', plannedFor: '2026-01-01' } } },
    { type: 'carryForward', args: { id: 'old', today: '2026-01-05' } },
  )).body.data
  const old = d.tasks.find((t) => t.id === 'old')
  assert.equal(old.rolledOver, 1)
  assert.equal(old.carriedFrom, '2026-01-01')
  const db = new DatabaseSync(path.join(dir, 'adhdial.db'))
  assert.equal(db.prepare("SELECT carried_from FROM tasks WHERE id = 'old'").get().carried_from, '2026-01-01')
  db.close()
})

async function signIn(email) {
  const r = await fetch(`${B}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'password123' }) })
  return { sid: r.headers.get('set-cookie').split(';')[0].split('=')[1] }
}

test('order, waiting, custom repeats and weekly reviews survive the database and work over MCP', async () => {
  const a = agent()
  assert.equal((await a('/api/auth/login', { method: 'POST', body: { email: 'a@x.com', password: 'password123' } })).status, 200)
  const ops = (...list) => a('/api/ops', { method: 'POST', body: { ops: list } })
  await ops(
    { type: 'addTask', args: { id: 'o1', now: 10, draft: { title: 'Order one', status: 'next' } } },
    { type: 'addTask', args: { id: 'o2', now: 11, draft: { title: 'Order two', status: 'next' } } },
    { type: 'reorderTasks', args: { ids: ['o1', 'o2'] } },
    { type: 'updateTask', args: { id: 'o2', patch: { status: 'waiting', waitingOn: 'Sam', followUp: '2026-12-03' } } },
    { type: 'saveReview', args: { week: '2025-06-04', text: 'Slides' } },
  )
  assert.equal((await ops({ type: 'updateTask', args: { id: 'o1', patch: { repeat: { every: 1, unit: 'week', days: [9] } } } })).status, 400, 'a weekday out of range is refused')

  const tok = (await a('/api/tokens', { method: 'POST', body: { name: 'new' } })).body.token
  const c = await mcp(tok)
  const call = async (name, args) => {
    const r = await c.callTool({ name, arguments: args })
    assert.ok(!r.isError, r.content[0].text)
    return r.content[0].text
  }
  await call('update_task', { task: 'Order one', repeat: { unit: 'week', on_days: ['mon', 'thu'], after_done: true } })
  await call('reorder_tasks', { tasks: ['Order two', 'Order one'] })
  await call('break_down_task', { task: 'Order one', steps: ['first', 'second'] })
  await call('edit_step', { task: 'Order one', step: 'second', text: 'Second, edited', position: 1 })
  const review = JSON.parse(await call('get_week_review', {}))
  assert.ok(review.waiting.some((t) => t.title === 'Order two' && t.waiting_on === 'Sam'))
  assert.match(await call('save_week_intentions', { text: 'Rest' }), /Saved/)
  const prompts = await c.listPrompts()
  assert.ok(prompts.prompts.some((p) => p.name === 'weekly_review'))
  await c.close()

  // A fresh server process reads it all back from SQLite, not just from its memory cache.
  const db = new DatabaseSync(path.join(dir, 'adhdial.db'))
  const rows = Object.fromEntries(db.prepare("SELECT id, sort_order, waiting_on, follow_up, status, repeat, steps FROM tasks WHERE id IN ('o1','o2')").all().map((r) => [r.id, r]))
  assert.ok(rows.o2.sort_order < rows.o1.sort_order, 'reordered over MCP')
  assert.equal(rows.o2.status, 'waiting')
  assert.equal(rows.o2.waiting_on, 'Sam')
  assert.equal(rows.o2.follow_up, '2026-12-03')
  assert.deepEqual(JSON.parse(rows.o1.repeat), { every: 1, unit: 'week', days: [1, 4], from: 'done' })
  assert.deepEqual(JSON.parse(rows.o1.steps).map((s) => s.text), ['Second, edited', 'first'])
  assert.equal(db.prepare("SELECT text FROM reviews WHERE week = '2025-06-02'").get().text, 'Slides', 'filed under its Monday')
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM reviews WHERE text = 'Rest'").get().n, 1)
  db.close()
})

test('plan for any day and snooze: stored in the database and over MCP', async () => {
  const a = agent()
  assert.equal((await a('/api/auth/login', { method: 'POST', body: { email: 'a@x.com', password: 'password123' } })).status, 200)
  const ops = (...list) => a('/api/ops', { method: 'POST', body: { ops: list } })
  await ops(
    { type: 'addTask', args: { id: 's1', now: 20, draft: { title: 'Snooze me', status: 'inbox' } } },
    { type: 'addTask', args: { id: 's2', now: 21, draft: { title: 'Plan me later', status: 'next' } } },
    { type: 'snoozeTask', args: { id: 's1', until: '2099-01-05', today: '2099-01-01' } },
  )
  assert.equal((await ops({ type: 'snoozeTask', args: { id: 's1', until: 'soon', today: '2099-01-01' } })).status, 400)

  const tok = (await a('/api/tokens', { method: 'POST', body: { name: 'snooze' } })).body.token
  const c = await mcp(tok)
  const call = async (name, args) => {
    const r = await c.callTool({ name, arguments: args })
    assert.ok(!r.isError, r.content[0].text)
    return r.content[0].text
  }
  assert.match(await call('reschedule', { task: 'Plan me later', to: '2099-02-03', snooze: true }), /snoozed until 2099-02-03/)
  assert.match(await call('reschedule', { task: 'Plan me later', to: 'tomorrow' }), /planned for/)
  const bad = await c.callTool({ name: 'reschedule', arguments: { task: 'Plan me later', to: '2000-01-01' } })
  assert.ok(bad.isError, 'a day in the past is explained, not applied')
  assert.ok(Array.isArray(JSON.parse(await call('upcoming', { days: 7 }))))
  await c.close()

  const db = new DatabaseSync(path.join(dir, 'adhdial.db'))
  const rows = Object.fromEntries(db.prepare("SELECT id, snoozed_until, planned_for, status FROM tasks WHERE id IN ('s1','s2')").all().map((r) => [r.id, r]))
  assert.equal(rows.s1.snoozed_until, '2099-01-05')
  assert.equal(rows.s1.planned_for, '2099-01-05')
  assert.equal(rows.s1.status, 'next')
  assert.equal(rows.s2.snoozed_until, null, 'planning it again ends the snooze')
  db.close()
})

test('let go: the server clock decides the 30 days, never a device', async () => {
  const a = agent()
  assert.equal((await a('/api/auth/login', { method: 'POST', body: { email: 'a@x.com', password: 'password123' } })).status, 200)
  const ops = (...list) => a('/api/ops', { method: 'POST', body: { ops: list } })
  const before = Date.now()
  await ops(
    { type: 'addTask', args: { id: 'skew', now: 40, draft: { title: 'Skewed clock', status: 'next' } } },
    { type: 'deleteTask', args: { id: 'skew', now: 5 } }, // a clock years behind
  )
  const t = (await a('/api/state')).body.data.trash.tasks.find((x) => x.id === 'skew')
  assert.ok(t.deletedAt >= before, 'stamped with the server’s time')
  await ops({ type: 'purgeTrash', args: { before: Date.now() + 365 * 86_400_000 } }) // a clock a year ahead
  assert.ok((await a('/api/state')).body.data.trash.tasks.some((x) => x.id === 'skew'), 'a device can’t clear out what is still inside the 30 days')
})

test('let go: kept in the database for 30 days and restorable after a reload', async () => {
  const a = agent()
  assert.equal((await a('/api/auth/login', { method: 'POST', body: { email: 'a@x.com', password: 'password123' } })).status, 200)
  const ops = (...list) => a('/api/ops', { method: 'POST', body: { ops: list } })
  await ops(
    { type: 'addTask', args: { id: 'trash1', now: 30, draft: { title: 'Let me go', status: 'next' } } },
    { type: 'addNote', args: { id: 'trashn', now: 30, note: { title: 'Old note' } } },
    { type: 'deleteTask', args: { id: 'trash1', now: Date.now() } },
    { type: 'deleteNote', args: { id: 'trashn', now: 5 } },
  )
  const db = new DatabaseSync(path.join(dir, 'adhdial.db'))
  assert.ok(db.prepare("SELECT deleted_at FROM tasks WHERE id = 'trash1'").get().deleted_at > 0, 'kept, marked as let go')
  db.close()
  const s = (await a('/api/state')).body.data
  assert.ok(!s.tasks.some((t) => t.id === 'trash1'), 'not in any list')
  assert.equal(s.trash.tasks.find((t) => t.id === 'trash1').title, 'Let me go')
  await ops({ type: 'undeleteTask', args: { id: 'trash1' } })
  const s2 = (await a('/api/state')).body.data
  assert.ok(s2.tasks.some((t) => t.id === 'trash1'), 'restored')
  // A project comes back too, with its tasks linked again.
  await ops(
    { type: 'addProject', args: { id: 'trashp', now: 30, project: { name: 'Old project' } } },
    { type: 'updateTask', args: { id: 'trash1', patch: { projectId: 'trashp' } } },
    { type: 'deleteProject', args: { id: 'trashp' } }, // an older tab sends no time
  )
  const pdb = new DatabaseSync(path.join(dir, 'adhdial.db'))
  const row = pdb.prepare("SELECT deleted_at, project FROM trashed_projects WHERE id = 'trashp'").get()
  assert.equal(pdb.prepare("SELECT COUNT(*) AS n FROM projects WHERE id = 'trashp'").get().n, 0, 'an older server would not see it')
  pdb.close()
  assert.ok(row.deleted_at > 5, 'kept, stamped with the server’s time')
  assert.deepEqual(JSON.parse(row.project).taskIds, ['trash1'])
  await ops({ type: 'undeleteProject', args: { id: 'trashp' } })
  const s3 = (await a('/api/state')).body.data
  assert.ok(s3.projects.some((p) => p.id === 'trashp'))
  assert.equal(s3.tasks.find((t) => t.id === 'trash1').projectId, 'trashp')
  // "Clear away now" removes it for good.
  await ops({ type: 'purgeTrash', args: { ids: ['trashn'] } })
  const db2 = new DatabaseSync(path.join(dir, 'adhdial.db'))
  assert.equal(db2.prepare("SELECT COUNT(*) AS n FROM notes WHERE id = 'trashn'").get().n, 0)
  db2.close()
})

test('focus timer: one device starts it, another sees and stops it', async () => {
  const laptop = agent()
  const phone = agent()
  for (const a of [laptop, phone]) assert.equal((await a('/api/auth/login', { method: 'POST', body: { email: 'a@x.com', password: 'password123' } })).status, 200)
  const now = Date.now()
  await laptop('/api/ops', { method: 'POST', body: { ops: [{ type: 'startFocus', args: { phase: 'focus', minutes: 20, now, blockId: 'blk' } }] } })
  const seen = (await phone('/api/state')).body.data.focus
  assert.equal(seen.phase, 'focus')
  assert.equal(seen.endsAt, now + 20 * 60_000)
  assert.equal((await phone('/api/ops', { method: 'POST', body: { ops: [{ type: 'pauseFocus', args: { now: 'later' } }] } })).status, 400, 'bad timer ops are refused')
  await phone('/api/ops', { method: 'POST', body: { ops: [{ type: 'stopFocus', args: { now: now + 60_000 } }] } })
  const db = new DatabaseSync(path.join(dir, 'adhdial.db'))
  const row = db.prepare('SELECT focus FROM user_state LIMIT 1').all().map((r) => JSON.parse(r.focus ?? 'null')).find((f) => f?.blockId === 'blk')
  db.close()
  assert.equal(row.phase, 'idle', 'stored in the database')
  assert.equal((await laptop('/api/state')).body.data.focus.phase, 'idle')
})

test('reminders: subscribing checks the subscription and stays with its account', async () => {
  const a = agent()
  assert.equal((await a('/api/auth/login', { method: 'POST', body: { email: 'a@x.com', password: 'password123' } })).status, 200)
  const info = await a('/api/push')
  assert.equal(info.status, 200)
  assert.ok(info.body.publicKey.length > 80)
  const sub = (endpoint) => ({ subscription: { endpoint, keys: { p256dh: 'BAbc', auth: 'xyz' } } })
  for (const bad of ['http://push.example.com/x', 'https://localhost/x', 'https://127.0.0.1/x', 'https://10.0.0.5/x', 'https://router/x'])
    assert.equal((await a('/api/push/subscribe', { method: 'POST', body: sub(bad) })).status, 400, `refused: ${bad}`)
  // A name that doesn't resolve to a public address is refused too (resolution is unit-tested with a fake resolver).
  assert.equal((await a('/api/push/subscribe', { method: 'POST', body: sub('https://push.adhdial.invalid/x') })).status, 400)
  assert.equal((await a('/api/push?endpoint=https%3A%2F%2Fpush.adhdial.invalid%2Fx')).body.subscribed, false)
  assert.equal((await a('/api/ops', { method: 'POST', body: { ops: [{ type: 'updateSettings', args: { patch: { remindDueAt: 25 } } }] } })).status, 400, 'hours are checked')
})
