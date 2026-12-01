import { api } from './sync'

/**
 * Reminders on this device, via Web Push. The server sends them, so they arrive when the app
 * is closed too. Nothing is asked until she taps "Turn on" in Settings → Reminders.
 */

export type PushSupport = 'ok' | 'unsupported' | 'ios-install' | 'denied'

export function pushSupport(): PushSupport {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
  const installed = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  // iPhone and iPad only allow push for an app added to the Home Screen.
  if (ios && !installed) return 'ios-install'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  return 'ok'
}

async function registration() {
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) throw new Error('The app isn’t fully installed yet. Reload the page once and try again.')
  return reg
}

/** The key is base64url; the browser wants raw bytes. */
function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** Is this device signed up for reminders (in the browser and on the server)? */
export async function pushEnabled(): Promise<boolean> {
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return false
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()
  if (!sub) return false
  const r = await api<{ subscribed: boolean }>(`/api/push?endpoint=${encodeURIComponent(sub.endpoint)}`)
  return r.subscribed
}

export async function enablePush(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked for ADHDial. You can allow them in your browser’s site settings.')
  const { publicKey } = await api<{ publicKey: string }>('/api/push')
  const reg = await registration()
  let sub = await reg.pushManager.getSubscription()
  // A subscription made with another server key (a restored server, say) can't be used.
  const key = sub?.options.applicationServerKey
  if (sub && key && btoa(String.fromCharCode(...new Uint8Array(key))) !== btoa(String.fromCharCode(...keyBytes(publicKey)))) {
    await sub.unsubscribe()
    sub = null
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
  await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON() }) })
}

export async function disablePush(): Promise<void> {
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()
  if (!sub) return
  await api('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) })
  await sub.unsubscribe()
}

export const testPush = () => api<{ sent: number }>('/api/push/test', { method: 'POST' })
