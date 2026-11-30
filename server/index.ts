import express, { type NextFunction, type Request, type Response } from 'express'
import { timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { ops as OPS, type Op } from '../shared/model.ts'
import { DB } from './db.ts'
import { CalendarBridge } from './composio.ts'
import { createMcpServer } from './mcp.ts'
import { dayRange } from './time.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = Number(process.env.PORT ?? 8787)
const HOST = process.env.HOST ?? '0.0.0.0'
const TOKEN = process.env.ADHDIAL_TOKEN ?? ''
const DATA_DIR = path.resolve(process.env.DATA_DIR ?? path.join(root, 'data'))
const VERSION = '1.0.0'

const loopback = ['127.0.0.1', 'localhost', '::1'].includes(HOST)
if (!TOKEN && !loopback) {
  console.error('Refusing to start: set ADHDIAL_TOKEN (a long random secret) before exposing ADHDial beyond localhost.')
  process.exit(1)
}

const db = new DB(DATA_DIR)
await db.load()
const cal = new CalendarBridge(process.env.COMPOSIO_API_KEY, process.env.COMPOSIO_USER_ID ?? 'adhdial-user')

const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '10mb' }))

/* ───────────── auth ───────────── */

function tokenFrom(req: Request): string {
  const h = req.headers.authorization ?? ''
  if (h.toLowerCase().startsWith('bearer ')) return h.slice(7).trim()
  // Some MCP clients only accept a URL. Header auth is preferred; the query fallback is for those.
  return typeof req.query.key === 'string' ? req.query.key : ''
}

function auth(req: Request, res: Response, next: NextFunction) {
  if (!TOKEN) return next()
  const got = Buffer.from(tokenFrom(req))
  const want = Buffer.from(TOKEN)
  if (got.length === want.length && timingSafeEqual(got, want)) return next()
  res.status(401).json({ error: 'unauthorized' })
}

/* ───────────── app sync API ───────────── */

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, authRequired: !!TOKEN, composio: cal.configured, version: VERSION })
})

app.get('/api/state', auth, (req, res) => {
  const since = Number(req.query.since)
  if (!Number.isNaN(since) && req.query.since !== undefined && since === db.version) return void res.status(204).end()
  res.json({ version: db.version, data: db.data })
})

app.post('/api/ops', auth, (req, res) => {
  const list = req.body?.ops
  if (!Array.isArray(list) || list.some((o) => !o || typeof o.type !== 'string' || !(o.type in OPS))) {
    return void res.status(400).json({ error: 'ops must be an array of { type, args }' })
  }
  try {
    res.json(db.apply(list as Op[]))
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})

/* ───────────── integrations ───────────── */

app.get('/api/integrations', auth, async (_req, res) => {
  try {
    res.json({ composio: await cal.status() })
  } catch (e) {
    res.json({ composio: { configured: cal.configured, calendarConnected: false, error: (e as Error).message } })
  }
})

app.post('/api/integrations/calendar/connect', auth, async (_req, res) => {
  try {
    res.json({ url: await cal.connectCalendar() })
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})

app.get('/api/integrations/composio-mcp', auth, async (_req, res) => {
  try {
    res.json(await cal.mcpEndpoint())
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})

app.get('/api/calendar', auth, async (req, res) => {
  if (!cal.configured) return void res.json({ available: false, events: [] })
  try {
    const day = typeof req.query.date === 'string' ? req.query.date : db.today()
    const [a, b] = dayRange(day, db.data.settings.timezone || 'UTC', Math.min(14, Number(req.query.days) || 1))
    res.json({ available: true, events: await cal.events(a, b) })
  } catch (e) {
    res.json({ available: false, events: [], error: (e as Error).message })
  }
})

app.post('/api/calendar/block', auth, async (req, res) => {
  const { title, start, minutes } = req.body ?? {}
  const at = new Date(start)
  if (typeof title !== 'string' || isNaN(at.getTime()) || !(minutes > 0)) return void res.status(400).json({ error: 'title, start (ISO) and minutes are required' })
  try {
    await cal.createEvent({ title: `🎯 ${title}`, start: at, minutes: Math.min(480, Math.round(minutes)), description: 'Time block from ADHDial', timezone: db.data.settings.timezone || 'UTC' })
    res.json({ ok: true })
  } catch (e) {
    res.status(400).json({ error: (e as Error).message })
  }
})

/* ───────────── MCP (for Grok & any MCP client) ───────────── */

// Stateless Streamable HTTP: a fresh server + transport per request. Simple and horizontally safe.
app.post('/mcp', auth, async (req, res) => {
  const server = createMcpServer(db, cal)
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

const httpServer = app.listen(PORT, HOST, () => {
  console.log(`ADHDial on http://${HOST}:${PORT}  ·  MCP at /mcp  ·  data in ${DATA_DIR}`)
  if (!TOKEN) console.warn('⚠️  No ADHDIAL_TOKEN set — fine on localhost only.')
  if (!cal.configured) console.log('ℹ️  COMPOSIO_API_KEY not set — calendar features disabled.')
})

const shutdown = async () => {
  httpServer.close()
  await db.flush()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
