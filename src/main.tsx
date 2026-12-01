import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import App from './App.tsx'
import { startSync } from './lib/sync'
import { listenForNotificationClicks } from './lib/notify'

void startSync()
listenForNotificationClicks()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
