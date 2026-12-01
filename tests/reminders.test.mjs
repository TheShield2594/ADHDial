// Reminders: what gets sent when, and the push plumbing around it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { register } from 'tsx/esm/api'

register()
const { emptyData, defaultSettings, inQuietHours } = await import('../shared/model.ts')
const { dueReminders } = await import('../server/reminders.ts')
const { DB } = await import('../server/db.ts')
const { Push } = await import('../server/push.ts')
const { publicAddress, publicEndpoint } = await import('../server/netguard.ts')

// 2026-12-01 09:05 in London (UTC in winter)
const at = (h, m = 5) => new Date(Date.UTC(2026, 11, 1, h, m))
const data = (settings = {}, extra = {}) => ({ ...emptyData(), settings: { ...defaultSettings, timezone: 'Europe/London', ...settings }, ...extra })
const task = (id, extra) => ({ id, title: id, notes: '', status: 'next', projectId: null, energy: null, estimate: null, spent: 0, steps: [], plannedFor: null, big: false, due: null, leftOff: '', rolledOver: 0, carriedFrom: null, createdAt: 1, doneAt: null, source: null, repeat: null, order: 0, waitingOn: '', followUp: null, snoozedUntil: null, ...extra })

test('quiet hours wrap past midnight', () => {
  assert.ok(inQuietHours(23, 22, 7))
  assert.ok(inQuietHours(3, 22, 7))
  assert.ok(!inQuietHours(7, 22, 7))
  assert.ok(inQuietHours(13, 12, 14))
  assert.ok(!inQuietHours(3, null, 7), 'no window, never quiet')
})

test('nothing is sent unless she asked for it', () => {
  assert.deepEqual(dueReminders(data({}, { tasks: [task('Rent', { due: '2026-12-01' })] }), at(9)), [])
})

test('due today: only at her hour, only on days something is due, never snoozed or done', () => {
  const d = data({ remindDueAt: 9 }, { tasks: [task('Rent', { due: '2026-12-01' }), task('Done', { due: '2026-12-01', status: 'done' }), task('Later', { due: '2026-12-01', snoozedUntil: '2026-12-03' })] })
  const r = dueReminders(d, at(9))
  assert.equal(r.length, 1)
  assert.equal(r[0].key, 'due:2026-12-01')
  assert.equal(r[0].title, 'Due today')
  assert.match(r[0].body, /Rent/)
  assert.deepEqual(dueReminders(d, at(10)), [], 'not at another hour')
  assert.deepEqual(dueReminders(data({ remindDueAt: 9 }), at(9)), [], 'nothing due, nothing sent')
  assert.match(dueReminders(data({ remindDueAt: 9 }, { tasks: [task('A', { due: '2026-12-01' }), task('B', { due: '2026-12-01' })] }), at(9))[0].title, /2 things/)
})

test('pick your three and wind down skip themselves once done', () => {
  const s = { remindBigAt: 9, remindWindDownAt: 21 }
  assert.equal(dueReminders(data(s), at(9))[0].key, 'big:2026-12-01')
  assert.deepEqual(dueReminders(data(s, { tasks: [task('Big', { plannedFor: '2026-12-01', big: true })] }), at(9)), [], 'already picked')
  assert.deepEqual(dueReminders(data(s, { tasks: [task('Big', { plannedFor: '2026-12-01', big: true, status: 'done' })] }), at(9)), [], 'picked and already done')
  assert.equal(dueReminders(data({ ...s, quietFrom: 22 }), at(21))[0].key, 'wind:2026-12-01')
  assert.deepEqual(dueReminders(data(s, { shutdowns: { '2026-12-01': 'done' } }), at(21)), [], 'already wound down')
  // 1 am still belongs to the evening before (her day starts at 4)
  assert.equal(dueReminders(data({ remindWindDownAt: 1, quietFrom: null }), new Date(Date.UTC(2026, 11, 2, 1, 5)))[0].key, 'wind:2026-12-01')
})

test('quiet hours hold scheduled reminders, but a timer she started still ends', () => {
  const endsAt = at(23, 0).getTime() - 30_000
  const d = data({ remindWindDownAt: 23, quietFrom: 22, quietTo: 7 }, { focus: { phase: 'focus', taskId: 'T', blockId: 'b', endsAt, pausedLeft: null, total: 1, runStart: 1, lastFocusAt: 1 }, tasks: [task('T')] })
  const r = dueReminders(d, at(23, 0))
  assert.deepEqual(r.map((x) => x.key), [`focus:${endsAt}`])
  assert.match(r[0].body, /“T”/)
  assert.deepEqual(dueReminders({ ...d, settings: { ...d.settings, remindFocus: false } }, at(23, 0)), [], 'unless she turned that off')
  assert.deepEqual(dueReminders(d, new Date(endsAt + 60 * 60_000)), [], 'a timer that ended long ago is old news')
  const paused = { ...d, focus: { ...d.focus, endsAt: null, pausedLeft: 5 } }
  assert.deepEqual(dueReminders(paused, at(23, 0)), [], 'a paused timer never ends')
})

test('push: each reminder goes out once, to every device, and gone devices are forgotten', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'adhdial-push-'))
  const db = new DB(dir)
  try {
    const u = db.createUser({ email: 'p@x.com', name: 'P', passwordHash: 'x', role: 'member' })
    db.apply(u.id, [
      { type: 'updateSettings', args: { patch: { timezone: 'Europe/London', remindDueAt: 9, quietFrom: null } } },
      { type: 'addTask', args: { id: 'rent', now: 1, draft: { title: 'Pay rent', status: 'next', due: '2026-12-01' } } },
    ])
    const sub = (n) => ({ endpoint: `https://push.example.com/${n}`, keys: { p256dh: 'k', auth: 'a' } })
    db.addPushSub(u.id, sub('phone'))
    db.addPushSub(u.id, sub('gone'))
    const sent = []
    const push = new Push(db, {
      resolve: async () => ['93.184.216.34'],
      sender: async (s, payload) => {
        if (s.endpoint.endsWith('gone')) throw Object.assign(new Error('Gone'), { statusCode: 410 })
        sent.push([s.endpoint, JSON.parse(payload)])
        return { statusCode: 201, body: '', headers: {} }
      },
    })
    assert.match(push.publicKey, /^[A-Za-z0-9_-]{80,}$/, 'a VAPID key is made on first start')
    assert.equal(new Push(db).publicKey, push.publicKey, 'and kept, so devices stay subscribed')
    await push.tick(() => at(9))
    await push.tick(() => at(9, 30))
    assert.equal(sent.length, 1, 'once, however often the scheduler runs')
    assert.equal(sent[0][1].title, 'Due today')
    assert.equal(sent[0][1].tag, 'adhdial-due')
    assert.equal(sent[0][1].hash, '#/today')
    assert.deepEqual(db.pushSubs(u.id).map((s) => s.endpoint), ['https://push.example.com/phone'], 'a device that unsubscribed is dropped')
  } finally {
    db.sql.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a block one device finished still reaches the other devices, once', () => {
  const end = at(10, 0).getTime()
  const d = data({}, { focus: { phase: 'idle', taskId: null, blockId: 'b', endsAt: null, pausedLeft: null, total: 0, runStart: 1, lastFocusAt: end, ended: { phase: 'focus', at: end } } })
  const r = dueReminders(d, new Date(end + 30_000))
  assert.deepEqual(r.map((x) => x.key), [`focus:${end}`], 'same key as when it was still running, so never twice')
  assert.deepEqual(dueReminders(d, new Date(end + 60 * 60_000)), [], 'old news later')
})

test('push addresses: only public hosts, checked by name and by what they resolve to', async () => {
  for (const ip of ['10.0.0.5', '127.0.0.1', '169.254.169.254', '192.168.1.1', '172.20.0.1', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1']) assert.ok(!publicAddress(ip), ip)
  for (const ip of ['93.184.216.34', '142.250.80.10', '2a00:1450:4001:80b::200e']) assert.ok(publicAddress(ip), ip)
  const pub = async () => ['142.250.80.10']
  assert.ok(await publicEndpoint('https://fcm.googleapis.com/fcm/send/x', pub))
  assert.ok(!(await publicEndpoint('https://wiki.corp.example.com/x', async () => ['10.1.2.3'])), 'a public-looking name that resolves inward')
  assert.ok(!(await publicEndpoint('https://mixed.example.com/x', async () => ['142.250.80.10', '127.0.0.1'])), 'any private address is enough to refuse')
  assert.ok(!(await publicEndpoint('https://nope.example.com/x', async () => { throw new Error('ENOTFOUND') })), 'unresolvable is refused')
  for (const bad of ['http://push.example.com/x', 'https://localhost/x', 'https://10.0.0.5/x', 'https://router/x']) assert.ok(!(await publicEndpoint(bad, pub)), bad)
})

test('push: nothing delivered gives the reminder back for the next tick; a private address is never sent to', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'adhdial-push-'))
  const db = new DB(dir)
  try {
    const u = db.createUser({ email: 'q@x.com', name: 'Q', passwordHash: 'x', role: 'member' })
    db.apply(u.id, [
      { type: 'updateSettings', args: { patch: { timezone: 'Europe/London', remindDueAt: 9, quietFrom: null } } },
      { type: 'addTask', args: { id: 'rent', now: 1, draft: { title: 'Pay rent', status: 'next', due: '2026-12-01' } } },
    ])
    db.addPushSub(u.id, { endpoint: 'https://push.example.com/phone', keys: { p256dh: 'k', auth: 'a' } })
    let fail = true
    let addr = '10.0.0.9'
    const sent = []
    const push = new Push(db, {
      resolve: async () => [addr],
      sender: async (s) => {
        if (fail) throw Object.assign(new Error('busy'), { statusCode: 503 })
        sent.push(s.endpoint)
        return { statusCode: 201, body: '', headers: {} }
      },
    })
    fail = false
    await push.tick(() => at(9))
    assert.equal(sent.length, 0, 'the address now resolves inward: not sent')
    addr = '93.184.216.34'
    fail = true
    await push.tick(() => at(9, 10))
    assert.equal(sent.length, 0)
    fail = false
    await push.tick(() => at(9, 20))
    assert.equal(sent.length, 1, 'tried again once it could be delivered')
    await push.tick(() => at(9, 30))
    assert.equal(sent.length, 1, 'and only once')
    assert.equal(db.pushSubs(u.id).length, 1, 'a passing failure keeps the device')
  } finally {
    db.sql.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
