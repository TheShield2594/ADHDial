// End-to-end smoke test: boots the real server on a temp database and exercises
// first-run setup, invites, per-user isolation, API tokens and MCP.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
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
