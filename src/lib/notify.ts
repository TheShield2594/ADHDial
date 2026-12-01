/**
 * System notifications. Android (Chrome and installed PWAs) only allows them through the
 * service worker — `new Notification()` throws there — so that's tried first.
 * The `tag` means two open tabs replace each other's notification instead of doubling it.
 */
export async function notify(title: string, body: string, opts: { tag?: string; hash?: string } = {}) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  const options: NotificationOptions = { body, tag: opts.tag ?? 'adhdial', icon: '/icon.svg', data: { hash: opts.hash ?? '#/today' } }
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) return void (await reg.showNotification(title, options))
  } catch {
    /* fall through to the page-level API */
  }
  try {
    const n = new Notification(title, options)
    n.onclick = () => {
      window.focus()
      if (opts.hash) location.hash = opts.hash
      n.close()
    }
  } catch {
    /* this browser can't show notifications from here; the chime still plays */
  }
}

/** Ask once, at a moment where it obviously helps (starting a timer), never on page load. */
export function askForNotifications() {
  if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission().catch(() => {})
}

/** The service worker asks us to show a page after a notification was tapped. */
export function listenForNotificationClicks() {
  navigator.serviceWorker?.addEventListener('message', (e: MessageEvent) => {
    const d = e.data as { type?: string; hash?: string } | null
    if (d?.type === 'adhdial:open' && typeof d.hash === 'string' && d.hash.startsWith('#/')) location.hash = d.hash
  })
}
