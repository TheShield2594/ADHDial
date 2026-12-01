import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fonts ship with the app: no requests to Google, and they work offline in the installed PWA.
import '@fontsource/atkinson-hyperlegible/400.css'
import '@fontsource/atkinson-hyperlegible/400-italic.css'
import '@fontsource/atkinson-hyperlegible/700.css'
import '@fontsource-variable/bricolage-grotesque/opsz.css'
import './styles.css'
import App from './App.tsx'
import { startSync } from './lib/sync'
import { listenForNotificationClicks } from './lib/notify'
import { readLaunch } from './lib/capture'

// Opened from the share sheet or a home-screen shortcut? Note it before anything reads the address.
readLaunch()
void startSync()
listenForNotificationClicks()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
