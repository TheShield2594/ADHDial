import { useEffect } from 'react'

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]'

/**
 * Keep the keyboard's place. Finishing, moving or letting go of something often removes the very
 * button that was pressed, and the browser then sends focus back to the top of the page. When that
 * happens, focus goes to the next control of the same kind (the next task's checkbox), then the
 * nearest one left, then the page itself. Keyboard only: a tap or click never moves focus.
 */
export function useKeepFocus() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // A click made with Enter, Space or a screen reader has no click count.
      const el = e.detail === 0 && e.target instanceof Element ? e.target.closest<HTMLElement>('button, a') : null
      if (!el) return
      const area = el.closest('[role="dialog"], main')
      const around = area ? [...area.querySelectorAll<HTMLElement>(FOCUSABLE)] : []
      const at = around.indexOf(el)
      const nearest = [...around.slice(at + 1), ...around.slice(0, Math.max(0, at)).reverse()]
      const kind = el.classList[0]
      const same = nearest.filter((x) => kind && kind !== 'btn' && x.classList[0] === kind)
      const settle = () => {
        if (el.isConnected || document.activeElement !== document.body) return
        const next = [...same, ...nearest].find((x) => x.isConnected && !x.closest('[inert]') && x.getClientRects().length > 0)
        if (next) next.focus()
        else document.getElementById('main')?.focus({ preventScroll: true })
      }
      // Two frames: React has drawn the change, and any dialog has taken or returned focus.
      const soon = () => requestAnimationFrame(() => requestAnimationFrame(settle))
      soon()
      // Opening another page happens a little later, when the address changes.
      const stop = new AbortController()
      window.addEventListener('hashchange', soon, { once: true, signal: stop.signal })
      setTimeout(() => stop.abort(), 1000)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])
}
