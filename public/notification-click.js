// Loaded into the generated service worker (vite.config.ts → workbox.importScripts).

// Reminders sent by the server (Settings → Reminders) arrive here, even when the app is closed.
self.addEventListener('push', (event) => {
  let d = {}
  try {
    d = event.data ? event.data.json() : {}
  } catch {
    d = { body: event.data ? event.data.text() : '' }
  }
  const hash = typeof d.hash === 'string' && d.hash.startsWith('#/') ? d.hash : '#/today'
  event.waitUntil(
    self.registration.showNotification(d.title || 'ADHDial', {
      body: d.body || '',
      // Same tag as the app's own notification, so a focus block ending never shows twice.
      tag: d.tag || 'adhdial',
      icon: '/icon.svg',
      badge: '/icon.svg',
      data: { hash },
    }),
  )
})

// Tapping an ADHDial notification brings the app forward on the page it's about.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const hash = (event.notification.data && event.notification.data.hash) || '#/today'
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const win = wins.find((w) => new URL(w.url).origin === self.location.origin)
      if (win) {
        win.postMessage({ type: 'adhdial:open', hash })
        return win.focus()
      }
      return self.clients.openWindow(`/${hash}`)
    })(),
  )
})
