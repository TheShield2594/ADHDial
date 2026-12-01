import { sharedDraft, type Draft } from '../../shared/model'

/**
 * Ways in from outside the app, so capturing never needs opening it first:
 * - the share sheet (manifest `share_target` → /share?title&text&url)
 * - home-screen shortcuts (long-press the icon → /?go=dump | focus)
 *
 * Shared things wait in this device's storage until the app is ready for them (signed in, data
 * loaded), so a share is never lost to a sign-in screen or a slow connection.
 */

const KEY = 'adhdial-shared'
export type Launch = 'dump' | 'focus' | null

let launch: Launch = null
/** Shares kept for this page when the device won't let us store them */
let unsaved: Draft[] = []

const read = (): Draft[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
/** True when stored. */
const write = (list: Draft[]): boolean => {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list.slice(-50)))
    else localStorage.removeItem(KEY)
    return true
  } catch {
    return false
  }
}

/** Run once at start-up, before the app reads the address: notes what we were opened for, then tidies the URL. */
export function readLaunch() {
  const u = new URL(location.href)
  const q = u.searchParams
  if (u.pathname === '/share') {
    const d = sharedDraft({ title: q.get('title'), text: q.get('text'), url: q.get('url') })
    // Can't store it (private mode, full storage)? Keep it for this page, so it's still added.
    if (d && !write([...read(), d])) unsaved = [...unsaved, d]
    history.replaceState(null, '', '/#/inbox')
    return
  }
  const go = q.get('go')
  if (go === 'dump' || go === 'focus') {
    launch = go
    history.replaceState(null, '', `/${go === 'focus' ? '#/focus' : u.hash || '#/today'}`)
  }
}

/** What a shortcut opened the app for (once). */
export function takeLaunch(): Launch {
  const l = launch
  launch = null
  return l
}

/** Shared things waiting to go into the brain dump (taken once). */
export function takeShared(): Draft[] {
  const list = [...read(), ...unsaved]
  unsaved = []
  write([])
  return list
}
