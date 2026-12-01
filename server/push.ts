import { Agent } from 'node:https'
import { generateVAPIDKeys, sendNotification } from 'web-push'
import type { DB, PushSub } from './db.ts'
import { guardedLookup, publicEndpoint, resolveAll, type Resolver } from './netguard.ts'
import { dueReminders, type Reminder } from './reminders.ts'

/** Connections to push services refuse private addresses at connect time, not only at subscribe time. */
const agent = new Agent({ keepAlive: true, lookup: guardedLookup as never })

/**
 * Web Push: reminders that reach her devices even when ADHDial isn't open.
 *
 * The server signs each push with its own VAPID key pair. It's made on first start and kept in
 * the database (or set VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY), so devices stay subscribed across
 * restarts. Payloads are encrypted for the device; the push service only sees ciphertext.
 */
export class Push {
  readonly publicKey: string
  private readonly privateKey: string
  private readonly subject: string
  private timer: ReturnType<typeof setInterval> | null = null
  private running = false
  private readonly sender: typeof sendNotification
  private readonly resolve: Resolver

  constructor(
    private readonly db: DB,
    opts: { publicKey?: string; privateKey?: string; subject?: string; publicUrl?: string; sender?: typeof sendNotification; resolve?: Resolver } = {},
  ) {
    this.sender = opts.sender ?? sendNotification
    this.resolve = opts.resolve ?? resolveAll
    let pub = opts.publicKey ?? db.kvGet('vapid_public')
    let priv = opts.privateKey ?? db.kvGet('vapid_private')
    if (!pub || !priv) {
      const k = generateVAPIDKeys()
      pub = k.publicKey
      priv = k.privateKey
      db.kvSet('vapid_public', pub)
      db.kvSet('vapid_private', priv)
    }
    this.publicKey = pub
    this.privateKey = priv
    // Push services want a way to reach whoever runs the server: an https URL or a mailto.
    const url = opts.publicUrl?.startsWith('https://') ? opts.publicUrl : undefined
    this.subject = opts.subject || url || 'mailto:admin@adhdial.invalid'
  }

  /** May the server send to this endpoint? A public https name that resolves only to public addresses. */
  allowed = (endpoint: string) => publicEndpoint(endpoint, this.resolve)

  /** Send to every device this person turned reminders on for. Returns how many got it. */
  async send(userId: string, r: Pick<Reminder, 'title' | 'body' | 'tag' | 'hash'>): Promise<number> {
    const subs = this.db.pushSubs(userId)
    const payload = JSON.stringify({ title: r.title, body: r.body, tag: r.tag, hash: r.hash })
    const results = await Promise.all(subs.map((s) => this.sendOne(s, payload)))
    return results.filter(Boolean).length
  }

  private async sendOne(s: PushSub, payload: string): Promise<boolean> {
    try {
      // Checked again before every send: the name may point somewhere else by now.
      if (!(await this.allowed(s.endpoint))) {
        console.warn('Push skipped: that device’s push address no longer resolves to a public host')
        return false
      }
      await this.sender(s, payload, {
        vapidDetails: { subject: this.subject, publicKey: this.publicKey, privateKey: this.privateKey },
        // A reminder that can't be delivered within the hour isn't worth delivering.
        TTL: 3600,
        timeout: 10_000,
        // Behind a proxy, the proxy connects; otherwise our agent refuses private addresses itself.
        ...(process.env.HTTPS_PROXY ? { proxy: process.env.HTTPS_PROXY } : { agent }),
      })
      return true
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      // Gone (unsubscribed, app uninstalled): forget the device. Anything else may be passing.
      if (code === 404 || code === 410) this.db.removePushSub(s.endpoint)
      else console.warn(`Push failed (${code ?? (e as Error).message})`)
      return false
    }
  }

  /**
   * Check everyone with a subscribed device and send what's due. Each person is judged at the
   * moment their turn comes (`clock`), so a slow send can't push the next one past its hour.
   * A reminder that reached no device is given back, so the next tick tries again; the push TTL
   * and the staleness limits in dueReminders() bound how long that goes on.
   */
  async tick(clock: () => Date = () => new Date()) {
    if (this.running) return
    this.running = true
    try {
      for (const uid of this.db.pushUsers()) {
        try {
          const { data } = this.db.load(uid)
          for (const r of dueReminders(data, clock())) {
            if (!this.db.claimReminder(uid, r.key)) continue
            const sent = await this.send(uid, r)
            if (sent === 0 && this.db.pushSubs(uid).length > 0) this.db.releaseReminder(uid, r.key)
          }
        } catch (e) {
          console.error('Reminders failed for one account', e)
        }
      }
      this.db.pruneReminders(clock().getTime() - 3 * 86_400_000)
    } finally {
      this.running = false
    }
  }

  /** Every 20 seconds: a focus block's end arrives on time, not up to a minute late. */
  start() {
    if (this.timer) return
    this.timer = setInterval(() => void this.tick(), 20_000)
    this.timer.unref()
  }
}
