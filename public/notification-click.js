// Loaded into the generated service worker (vite.config.ts → workbox.importScripts).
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
