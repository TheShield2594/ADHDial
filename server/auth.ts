import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import type { DB, User } from './db.ts'

/* ───────────── passwords (scrypt, built into Node) ───────────── */

const N = 16384
const KEYLEN = 64

function scryptAsync(pw: string, salt: Buffer): Promise<Buffer> {
  return new Promise((res, rej) => scrypt(pw.normalize('NFKC'), salt, KEYLEN, { N, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))))
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await scryptAsync(pw, salt)
  return `scrypt$${N}$${salt.toString('base64')}$${key.toString('base64')}`
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, , salt, key] = stored.split('$')
  if (alg !== 'scrypt' || !salt || !key) return false
  const want = Buffer.from(key, 'base64')
  const got = await scryptAsync(pw, Buffer.from(salt, 'base64'))
  return got.length === want.length && timingSafeEqual(got, want)
}

/** Burn the same time when the email doesn't exist, so login timing doesn't reveal accounts. */
let dummyHash: Promise<string> | null = null
export const dummyVerify = async (pw: string) => verifyPassword(pw, await (dummyHash ??= hashPassword('not-a-real-password')))

export function passwordProblem(pw: unknown): string | null {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password needs at least 8 characters.'
  if (pw.length > 200) return 'Password is too long.'
  return null
}

export const MAX_CRED = 200
export const emailOk = (e: unknown): e is string => typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()) && e.length <= 200

/* ───────────── cookies ───────────── */

export const COOKIE = 'adhdial_sid'
export const SESSION_TTL = 30 * 24 * 3600_000 // 30 days, sliding

export function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim())
  }
  return null
}

const isHttps = (req: Request) => req.secure || req.headers['x-forwarded-proto'] === 'https'

export function setSessionCookie(req: Request, res: Response, token: string) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL / 1000}${isHttps(req) ? '; Secure' : ''}`,
  )
}
export function clearSessionCookie(req: Request, res: Response) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(req) ? '; Secure' : ''}`)
}

/* ───────────── rate limiting (login, signup, reset) ───────────── */

const hits = new Map<string, { n: number; reset: number }>()

/** Count an attempt for `key`; true if it has now exceeded `max` within `windowMs`. */
export function limited(key: string, max = 10, windowMs = 15 * 60_000): boolean {
  recordFailure(key, windowMs)
  return isLimited(key, max)
}

/** Check without counting (e.g. before a login attempt). */
export function isLimited(key: string, max: number): boolean {
  const h = hits.get(key)
  return !!h && h.reset >= Date.now() && h.n > max
}

/** Count one attempt, e.g. a failed password. */
export function recordFailure(key: string, windowMs = 15 * 60_000) {
  const now = Date.now()
  const h = hits.get(key)
  if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + windowMs })
  else h.n++
}
setInterval(() => {
  const now = Date.now()
  for (const [k, v] of hits) if (v.reset < now) hits.delete(k)
}, 60_000).unref()

/* ───────────── request guards ───────────── */

declare module 'express-serve-static-core' {
  interface Request {
    user?: User
    via?: 'session' | 'token'
  }
}

function bearer(req: Request): string | null {
  const h = req.headers.authorization ?? ''
  if (h.toLowerCase().startsWith('bearer ')) return h.slice(7).trim()
  return null
}

/**
 * Resolve who is calling:
 *  - browser app → session cookie
 *  - Grok / MCP clients / scripts → personal API token (`Authorization: Bearer adh_…`)
 */
export function authenticate(db: DB, opts: { allowQueryKey?: boolean } = {}) {
  return (req: Request, res: Response, next: NextFunction) => {
    const tok = bearer(req) ?? (opts.allowQueryKey && typeof req.query.key === 'string' ? req.query.key : null)
    if (tok) {
      const u = db.apiTokenUser(tok)
      if (!u) return void res.status(401).json({ error: 'Invalid or revoked API token' })
      req.user = u
      req.via = 'token'
      return next()
    }
    // Cookie-authenticated writes must come from our own pages (CSRF defence on top of SameSite=Lax).
    // Checked before the session is looked up, because that lookup can extend the session.
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.headers.origin
      let sameHost = true
      if (origin) {
        try {
          sameHost = new URL(origin).host === req.headers.host
        } catch {
          sameHost = false // e.g. "Origin: null" from sandboxed frames
        }
      }
      if (!sameHost) return void res.status(403).json({ error: 'Cross-site request blocked' })
    }
    const sid = readCookie(req, COOKIE)
    const s = sid ? db.sessionUser(sid, SESSION_TTL) : null
    if (!s) return void res.status(401).json({ error: 'Please sign in' })
    // Keep the browser cookie in step with the server-side sliding expiry (only when it moved).
    if (s.renewed) setSessionCookie(req, res, sid!)
    req.user = s.user
    req.via = 'session'
    next()
  }
}

export function sessionOnly(req: Request, res: Response, next: NextFunction) {
  // Account & token management needs a real login, not an API token.
  if (req.via !== 'session') return void res.status(403).json({ error: 'Sign in to the app to do this.' })
  next()
}

export function adminOnly(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== 'admin' || req.via !== 'session') return void res.status(403).json({ error: 'Admins only' })
  next()
}
