import express, { type Request, type Response } from 'express'
import { existsSync, readFileSync, renameSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { freshExternal, normalize, safeDayStart, safeTimeZone, TRASH_MS, type Op } from '../shared/model.ts'
import { parseOp } from '../shared/schema.ts'
import { DB, secret, type Role, type User } from './db.ts'
import {
  adminOnly,
  authenticate,
  clearSessionCookie,
  COOKIE,
  dummyVerify,
  emailOk,
  hashPassword,
  isLimited,
  limited,
  MAX_CRED,
  recordFailure,
  passwordProblem,
  readCookie,
  SESSION_TTL,
  sessionOnly,
  setSessionCookie,
  verifyPassword,
} from './auth.ts'
import { ComposioHub, isApp } from './composio.ts'
import { createMcpServer } from './mcp.ts'
import { dayRange } from './time.ts'
import { Push } from './push.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// Plain `npm start` should pick up .env just like docker compose does.
if (existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'))
const PORT = Number(process.env.PORT ?? 8787)
const HOST = process.env.HOST ?? '0.0.0.0'
const DATA_DIR = path.resolve(process.env.DATA_DIR ?? path.join(root, 'data'))
const ALLOW_SIGNUP = process.env.ALLOW_SIGNUP === 'true'
const VERSION = '1.1.1'

const db = new DB(DATA_DIR)
const hub = new ComposioHub(process.env.COMPOSIO_API_KEY, process.env.COMPOSIO_USER_PREFIX ?? 'adhdial')
const push = new Push(db, {
  publicKey: process.env.VAPID_PUBLIC_KEY || undefined,
  privateKey: process.env.VAPID_PRIVATE_KEY || undefined,
  subject: process.env.VAPID_SUBJECT || undefined,
  publicUrl: process.env.PUBLIC_URL,
})

/**
 * First-run protection: until an admin exists, creating the first account needs a setup code
 * that only someone with access to the server logs (or env) can see.
 */
const setupCode = process.env.ADHDIAL_SETUP_CODE || secret(9)

const app = express()
app.disable('x-powered-by')
// Only trust X-Forwarded-For from proxies we know about, so clients can't pick their own
// rate-limit key. Default: a reverse proxy on the same machine. Behind Docker or a LAN proxy,
// set TRUST_PROXY to its address (or a count of hops); "false" disables it.
const trustProxy = process.env.TRUST_PROXY ?? 'loopback'
app.set('trust proxy', trustProxy === 'false' ? false : /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy)
app.use(express.json({ limit: '10mb' }))
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'same-origin')
  res.setHeader('X-Frame-Options', 'DENY')
  next()
})

const auth = authenticate(db)
const publicUser = (u: User) => ({ id: u.id, email: u.email, name: u.name, role: u.role, createdAt: u.createdAt })
const baseUrl = (req: Request) => process.env.PUBLIC_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`
const bad = (res: Response, error: string, code = 400) => void res.status(code).json({ error })
const ip = (req: Request) => req.ip ?? 'unknown'

function startSession(req: Request, res: Response, u: User) {
  setSessionCookie(req, res, db.createSession(u.id, SESSION_TTL, req.headers['user-agent'] ?? ''))
  res.json({ user: publicUser(u) })
}

/* ───────────── public ───────────── */

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, version: VERSION, composio: hub.configured, needsSetup: db.userCount() === 0, signupOpen: ALLOW_SIGNUP })
})

/** Create the first (admin) account. */
app.post('/api/auth/setup', async (req, res) => {
  if (db.userCount() > 0) return bad(res, 'Already set up — sign in instead.', 409)
  if (limited(`setup:${ip(req)}`, 10)) return bad(res, 'Too many attempts. Try again in a few minutes.', 429)
  const { name, email, password, code } = req.body ?? {}
  if (code !== setupCode) return bad(res, 'That setup code is wrong. It’s printed in the server log (or set via ADHDIAL_SETUP_CODE).')
  if (!emailOk(email)) return bad(res, 'Please enter a valid email.')
  const pwErr = passwordProblem(password)
  if (pwErr) return bad(res, pwErr)
  const passwordHash = await hashPassword(password)
  // Re-check after the await so two simultaneous setups can't both create an admin.
  if (db.userCount() > 0) return bad(res, 'Already set up — sign in instead.', 409)
  const legacy = legacyData()
  const u = db.createUser({ email, name: String(name ?? ''), passwordHash, role: 'admin' }, legacy?.data)
  legacy?.commit()
  console.log(`✓ Admin account created for ${u.email}`)
  startSession(req, res, u)
})

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {}
  if (typeof email !== 'string' || typeof password !== 'string' || email.length > MAX_CRED || password.length > MAX_CRED) {
    return bad(res, 'Email and password, please.')
  }
  // Per-IP limit is the broad guard. The per-email limit is keyed by IP too, so nobody can
  // lock someone else out, and it only counts failures.
  const emailKey = `login:${ip(req)}:${email.trim().toLowerCase()}`
  if (limited(`login:${ip(req)}`, 30) || isLimited(emailKey, 8)) return bad(res, 'Too many attempts. Take a breather and try again in 15 minutes.', 429)
  const found = db.userWithHash(email)
  const ok = found ? await verifyPassword(password, found.hash) : await dummyVerify(password)
  if (!found || !ok) {
    recordFailure(emailKey)
    return bad(res, 'That email and password don’t match.', 401)
  }
  startSession(req, res, found.user)
})

app.post('/api/auth/logout', (req, res) => {
  const sid = readCookie(req, COOKIE)
  if (sid) db.deleteSession(sid)
  clearSessionCookie(req, res)
  res.json({ ok: true })
})

/** Check an invite or reset link before showing the form. */
app.get('/api/auth/link/:kind/:code', (req, res) => {
  const kind = req.params.kind === 'reset' ? 'reset' : 'invite'
  const inv = db.findInvite(String(req.params.code), kind)
  if (!inv) return bad(res, 'This link has expired or was already used. Ask for a new one.', 404)
  const u = inv.userId ? db.userById(inv.userId) : null
  res.json({ kind, email: u?.email ?? inv.email ?? null })
})

app.post('/api/auth/register', async (req, res) => {
  if (limited(`register:${ip(req)}`, 10)) return bad(res, 'Too many attempts. Try again later.', 429)
  const { name, email, password, invite } = req.body ?? {}
  const check = (): { error?: string; code?: number; inv?: ReturnType<typeof db.findInvite> } => {
    const inv = typeof invite === 'string' ? db.findInvite(invite, 'invite') : null
    if (!inv && !ALLOW_SIGNUP) return { error: 'You need an invite link to join this ADHDial.', code: 403 }
    // An invite made out to one email can only be used with that email.
    if (inv?.email && inv.email.trim().toLowerCase() !== String(email).trim().toLowerCase())
      return { error: 'This invite was made for a different email address. Use that one, or ask for a new invite.', code: 403 }
    if (db.userWithHash(email)) return { error: 'There’s already an account with that email — try signing in.', code: 409 }
    return { inv }
  }
  if (!emailOk(email)) return bad(res, 'Please enter a valid email.')
  const pwErr = passwordProblem(password)
  if (pwErr) return bad(res, pwErr)
  const first = check()
  if (first.error) return bad(res, first.error, first.code)
  const passwordHash = await hashPassword(password)
  // Re-validate and write with no await in between, so an invite can only ever be used once.
  const c = check()
  if (c.error) return bad(res, c.error, c.code)
  const u = db.createUser({ email, name: String(name ?? ''), passwordHash, role: (c.inv?.role as Role) ?? 'member' })
  if (c.inv) db.useInvite(c.inv.id)
  startSession(req, res, u)
})

app.post('/api/auth/reset', async (req, res) => {
  if (limited(`reset:${ip(req)}`, 10)) return bad(res, 'Too many attempts. Try again later.', 429)
  const { code, password } = req.body ?? {}
  const find = () => (typeof code === 'string' ? db.findInvite(code, 'reset') : null)
  if (!find()?.userId) return bad(res, 'This reset link has expired or was already used.', 404)
  const pwErr = passwordProblem(password)
  if (pwErr) return bad(res, pwErr)
  const passwordHash = await hashPassword(password)
  const inv = find()
  if (!inv?.userId) return bad(res, 'This reset link has expired or was already used.', 404)
  db.updateUser(inv.userId, { passwordHash })
  db.useInvite(inv.id)
  db.deleteSessionsFor(inv.userId) // sign out everywhere else
  startSession(req, res, db.userById(inv.userId)!)
})

/* ───────────── account ───────────── */

app.get('/api/auth/me', auth, (req, res) => res.json({ user: publicUser(req.user!) }))

app.patch('/api/account', auth, sessionOnly, (req, res) => {
  const { name, email } = req.body ?? {}
  if (email !== undefined) {
    if (!emailOk(email)) return bad(res, 'Please enter a valid email.')
    const other = db.userWithHash(email)
    if (other && other.user.id !== req.user!.id) return bad(res, 'Another account uses that email.', 409)
  }
  db.updateUser(req.user!.id, { name: typeof name === 'string' ? name : undefined, email })
  res.json({ user: publicUser(db.userById(req.user!.id)!) })
})

app.post('/api/account/password', auth, sessionOnly, async (req, res) => {
  const { current, next } = req.body ?? {}
  if (limited(`pw:${req.user!.id}`, 8)) return bad(res, 'Too many attempts. Try again later.', 429)
  if (typeof current !== 'string' || !(await verifyPassword(current, db.passwordHash(req.user!.id)))) return bad(res, 'Your current password isn’t right.', 401)
  const pwErr = passwordProblem(next)
  if (pwErr) return bad(res, pwErr)
  db.updateUser(req.user!.id, { passwordHash: await hashPassword(next) })
  db.deleteSessionsFor(req.user!.id, readCookie(req, COOKIE) ?? undefined)
  res.json({ ok: true })
})

app.post('/api/account/logout-everywhere', auth, sessionOnly, (req, res) => {
  db.deleteSessionsFor(req.user!.id, readCookie(req, COOKIE) ?? undefined)
  res.json({ ok: true })
})

/* ───────────── personal API tokens (Grok / MCP) ───────────── */

app.get('/api/tokens', auth, sessionOnly, (req, res) => res.json({ tokens: db.listApiTokens(req.user!.id) }))
app.post('/api/tokens', auth, sessionOnly, (req, res) => {
  const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 60) : 'Grok'
  res.json(db.createApiToken(req.user!.id, name)) // the raw token is only ever shown once
})
app.delete('/api/tokens/:id', auth, sessionOnly, (req, res) => {
  if (!db.revokeApiToken(req.user!.id, String(req.params.id))) return bad(res, 'Not found', 404)
  res.json({ ok: true })
})

/* ───────────── admin: people ───────────── */

app.get('/api/admin/users', auth, adminOnly, (_req, res) => res.json({ users: db.listUsers().map(publicUser), invites: db.listInvites() }))

app.post('/api/admin/invites', auth, adminOnly, (req, res) => {
  const role: Role = req.body?.role === 'admin' ? 'admin' : 'member'
  const email = emailOk(req.body?.email) ? req.body.email.trim() : undefined
  const { code } = db.createInvite({ kind: 'invite', role, email, createdBy: req.user!.id, ttlMs: 7 * 24 * 3600_000 })
  res.json({ url: `${baseUrl(req)}/#/invite/${code}`, expiresInDays: 7 })
})
app.delete('/api/admin/invites/:id', auth, adminOnly, (req, res) => {
  db.revokeInvite(String(req.params.id))
  res.json({ ok: true })
})

app.post('/api/admin/users/:id/reset-link', auth, adminOnly, (req, res) => {
  const u = db.userById(String(req.params.id))
  if (!u) return bad(res, 'No such user', 404)
  const { code } = db.createInvite({ kind: 'reset', userId: u.id, createdBy: req.user!.id, ttlMs: 24 * 3600_000 })
  res.json({ url: `${baseUrl(req)}/#/reset/${code}`, expiresInHours: 24 })
})

app.patch('/api/admin/users/:id', auth, adminOnly, (req, res) => {
  const u = db.userById(String(req.params.id))
  if (!u) return bad(res, 'No such user', 404)
  const role = req.body?.role
  if (role !== 'admin' && role !== 'member') return bad(res, 'role must be admin or member')
  if (u.role === 'admin' && role === 'member' && db.listUsers().filter((x) => x.role === 'admin').length === 1) return bad(res, 'There must be at least one admin.')
  db.updateUser(u.id, { role })
  res.json({ user: publicUser(db.userById(u.id)!) })
})

app.delete('/api/admin/users/:id', auth, adminOnly, async (req, res) => {
  const id = String(req.params.id)
  if (id === req.user!.id) return bad(res, 'You can’t remove your own account here.')
  if (!db.userById(id)) return bad(res, 'No such user', 404)
  // Their connected apps go first, so no mail or calendar access outlives the account.
  if (hub.configured) {
    try {
      await hub.forUser(id).disconnectAll()
    } catch (e) {
      return bad(res, `Couldn’t disconnect their connected apps, so the account was kept. Try again in a moment. (${(e as Error).message})`, 502)
    }
  }
  db.deleteUser(id)
  hub.forget(id)
  res.json({ ok: true })
})

/* ───────────── your data (sync) ───────────── */

app.get('/api/state', auth, (req, res) => {
  const { data, version } = db.load(req.user!.id)
  if (req.query.since !== undefined && Number(req.query.since) === version) return void res.status(204).end()
  res.json({ version, data, user: publicUser(req.user!) })
})

app.post('/api/ops', auth, (req, res) => {
  const list = req.body?.ops
  if (!Array.isArray(list) || list.length > 500) return bad(res, 'ops must be an array of { type, args }')
  // Every op's arguments are checked before any of them is applied, so the batch is all or nothing.
  const clean: Op[] = []
  for (const raw of list) {
    const r = parseOp(raw)
    if (!r.ok) return bad(res, r.error)
    clean.push(r.op as Op)
  }
  try {
    for (const o of clean) if (o.type === 'importAll') o.args = { data: normalize(o.args?.data) }
    // The 30-day window is the server's promise, so its clock decides it, never a device's.
    const now = Date.now()
    for (const o of clean) {
      if ((o.type === 'deleteTask' || o.type === 'deleteNote') && typeof o.args.now === 'number') o.args = { ...o.args, now }
      // Always stamped: a tab still on an older version sends no time, and its delete should be recoverable too.
      if (o.type === 'deleteProject') o.args = { ...o.args, now }
      if (o.type === 'purgeTrash' && typeof o.args.before === 'number') o.args = { ...o.args, before: Math.min(o.args.before, now - TRASH_MS) }
    }
    res.json(db.apply(req.user!.id, clean))
  } catch (e) {
    bad(res, (e as Error).message)
  }
})

/* ───────────── reminders (Web Push) ───────────── */

const pushSub = (x: unknown) => {
  const s = x as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null
  const ok =
    !!s &&
    typeof s.endpoint === 'string' &&
    s.endpoint.startsWith('https://') &&
    s.endpoint.length < 2000 &&
    typeof s.keys?.p256dh === 'string' &&
    typeof s.keys?.auth === 'string' &&
    s.keys.p256dh.length < 500 &&
    s.keys.auth.length < 500
  return ok ? { endpoint: s!.endpoint as string, keys: { p256dh: s!.keys!.p256dh as string, auth: s!.keys!.auth as string } } : null
}

/** The key a device subscribes with, and whether this device (by its endpoint) already is. */
app.get('/api/push', auth, sessionOnly, (req, res) => {
  const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint : ''
  res.json({ publicKey: push.publicKey, subscribed: !!endpoint && db.hasPushSub(req.user!.id, endpoint) })
})
app.post('/api/push/subscribe', auth, sessionOnly, async (req, res) => {
  const s = pushSub(req.body?.subscription)
  if (!s) return bad(res, 'That doesn’t look like a push subscription.')
  // Push services are public hosts; never let a subscription point the server at its own network.
  if (!(await push.allowed(s.endpoint))) return bad(res, 'That push address isn’t a public push service.')
  db.addPushSub(req.user!.id, s, req.headers['user-agent'] ?? '')
  res.json({ ok: true })
})
app.post('/api/push/unsubscribe', auth, sessionOnly, (req, res) => {
  if (typeof req.body?.endpoint === 'string') db.removePushSub(req.body.endpoint, req.user!.id)
  res.json({ ok: true })
})
app.post('/api/push/test', auth, sessionOnly, async (req, res) => {
  if (limited(`push:${req.user!.id}`, 10)) return bad(res, 'That’s plenty of tests for now. Try again in a few minutes.', 429)
  const sent = await push.send(req.user!.id, { title: 'Reminders are on 🌿', body: 'This is how they’ll look. Quiet, and only when you asked.', tag: 'adhdial-test', hash: '#/settings' })
  res.json({ sent })
})

/* ───────────── integrations ───────────── */

app.get('/api/integrations', auth, async (req, res) => {
  try {
    res.json({ composio: await hub.forUser(req.user!.id).status() })
  } catch (e) {
    res.json({ composio: { configured: hub.configured, calendarConnected: false, apps: [], error: hub.keyProblem ?? (e as Error).message } })
  }
})

// `calendar` is what older cached copies of the app still ask for.
const appSlug = (v: unknown) => (v === 'calendar' ? 'googlecalendar' : String(v))

app.post('/api/integrations/:app/connect', auth, sessionOnly, async (req, res) => {
  if (!isApp(appSlug(req.params.app))) return bad(res, 'Unknown app.', 404)
  try {
    res.json({ url: await hub.forUser(req.user!.id).connect(appSlug(req.params.app)) })
  } catch (e) {
    bad(res, (e as Error).message)
  }
})

app.post('/api/integrations/:app/disconnect', auth, sessionOnly, async (req, res) => {
  if (!isApp(appSlug(req.params.app))) return bad(res, 'Unknown app.', 404)
  try {
    await hub.forUser(req.user!.id).disconnect(appSlug(req.params.app))
    res.json({ ok: true })
  } catch (e) {
    bad(res, (e as Error).message)
  }
})

/** Flagged mail and open tasks from connected apps, minus anything already kept or dismissed. */
app.get('/api/external', auth, async (req, res) => {
  if (!hub.configured) return void res.json({ available: false, items: [], errors: [] })
  try {
    const uid = req.user!.id
    const { items, errors } = await hub.forUser(uid).items()
    res.json({ available: true, items: freshExternal(db.load(uid).data, items), errors })
  } catch (e) {
    res.json({ available: false, items: [], errors: [{ app: 'composio', message: (e as Error).message }] })
  }
})

app.get('/api/integrations/composio-mcp', auth, sessionOnly, async (req, res) => {
  try {
    res.json(await hub.forUser(req.user!.id).mcpEndpoint())
  } catch (e) {
    bad(res, (e as Error).message)
  }
})

app.get('/api/calendar', auth, async (req, res) => {
  if (!hub.configured) return void res.json({ available: false, events: [] })
  try {
    const uid = req.user!.id
    const day = typeof req.query.date === 'string' ? req.query.date : db.today(uid)
    const tz = safeTimeZone(db.load(uid).data.settings.timezone)
    const [a, b] = dayRange(day, tz, Math.min(14, Number(req.query.days) || 1), safeDayStart(db.load(uid).data.settings.dayStartsAt))
    res.json({ available: true, events: await hub.forUser(uid).events(a, b, tz) })
  } catch (e) {
    res.json({ available: false, events: [], error: (e as Error).message })
  }
})

app.post('/api/calendar/block', auth, async (req, res) => {
  const { title, start, minutes } = req.body ?? {}
  const at = new Date(start)
  if (typeof title !== 'string' || isNaN(at.getTime()) || !(minutes > 0)) return bad(res, 'title, start (ISO) and minutes are required')
  try {
    const settings = db.load(req.user!.id).data.settings
    const tz = safeTimeZone(settings.timezone)
    const calendar = await hub
      .forUser(req.user!.id)
      .createEvent({ title: `🎯 ${title}`, start: at, minutes: Math.min(480, Math.round(minutes)), description: 'Time block from ADHDial', timezone: tz }, settings.blockCalendar)
    res.json({ ok: true, calendar })
  } catch (e) {
    bad(res, (e as Error).message)
  }
})

/* ───────────── MCP (Grok & any MCP client) — per-user API token ───────────── */

const mcpAuth = authenticate(db, { allowQueryKey: true })
app.post('/mcp', mcpAuth, async (req, res) => {
  if (req.via !== 'token') return bad(res, 'Use a personal API token (Settings → Connections) to connect an assistant.', 401)
  const server = createMcpServer(db, req.user!.id, hub)
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => {
    void transport.close()
    void server.close()
  })
  try {
    await server.connect(transport)
    await transport.handleRequest(req, res, req.body)
  } catch (e) {
    console.error('MCP error', e)
    if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null })
  }
})
const notAllowed = (_req: Request, res: Response) =>
  void res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed (stateless server: use POST).' }, id: null })
app.get('/mcp', notAllowed)
app.delete('/mcp', notAllowed)

/* ───────────── the web app ───────────── */

const dist = path.join(root, 'dist')
if (existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }))
  app.get(/^\/(?!api\/|mcp).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')))
}
app.use('/api', (_req, res) => bad(res, 'Not found', 404))

/**
 * Data from the earlier single-user JSON version becomes the first admin's data.
 * The file is only renamed (`commit`) once the account really exists.
 */
function legacyData() {
  const file = path.join(DATA_DIR, 'adhdial.json')
  if (!existsSync(file)) return undefined
  try {
    const data = normalize(JSON.parse(readFileSync(file, 'utf8')).data)
    return {
      data,
      commit: () => {
        renameSync(file, `${file}.imported`)
        console.log('✓ Imported data from the previous single-user version')
      },
    }
  } catch {
    return undefined
  }
}

/** Recently let go keeps things for 30 days, then they're gone for good. */
function purgeTrash() {
  const before = Date.now() - TRASH_MS
  for (const uid of db.usersWithOldTrash(before)) {
    try {
      db.apply(uid, [{ type: 'purgeTrash', args: { before } }])
    } catch (e) {
      console.error('Clearing out let-go items failed', e)
    }
  }
}
purgeTrash()
push.start()
setInterval(() => {
  db.pruneSessions()
  purgeTrash()
}, 3600_000).unref()

const httpServer = app.listen(PORT, HOST, () => {
  console.log(`ADHDial ${VERSION} on http://${HOST}:${PORT}  ·  MCP at /mcp  ·  database in ${DATA_DIR}`)
  if (db.userCount() === 0) {
    console.log('\n  ┌──────────────────────────────────────────────┐')
    console.log(`  │  First-run setup code:  ${setupCode.padEnd(21)}│`)
    console.log('  │  Open the app and create the admin account.  │')
    console.log('  └──────────────────────────────────────────────┘\n')
  }
  if (!hub.configured) console.log('ℹ️  COMPOSIO_API_KEY not set — calendar and app connections disabled.')
  if (hub.keyProblem) console.log(`⚠️  ${hub.keyProblem}`)
})

const shutdown = () => {
  httpServer.close()
  db.sql.close()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
