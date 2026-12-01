import { useEffect, useRef } from 'react'

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Make an element behave as a modal dialog: focus moves inside, Tab stays inside,
 * Escape closes (if `onClose` given), the rest of the app is inert, and focus
 * goes back to where it was afterwards.
 */
export function useDialog<T extends HTMLElement>(onClose?: () => void) {
  const ref = useRef<T>(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const opener = document.activeElement as HTMLElement | null
    const wrap = el.closest('.modal-wrap') ?? el
    // The toast stays reachable: an Undo for something done inside the dialog must still work.
    const others = [...(document.querySelector('.shell')?.children ?? [])].filter(
      (c) => !c.contains(wrap) && !c.hasAttribute('inert') && !c.classList.contains('toast-region'),
    )
    others.forEach((c) => c.setAttribute('inert', ''))
    ;(el.querySelector<HTMLElement>('[data-autofocus]') ?? el.querySelector<HTMLElement>('[autofocus], input, ' + FOCUSABLE) ?? el).focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && close.current) {
        e.stopPropagation()
        close.current()
      } else if (e.key === 'Tab') {
        const f = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)]
        if (!f.length) return e.preventDefault()
        const first = f[0]
        const last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    el.addEventListener('keydown', onKey)
    return () => {
      el.removeEventListener('keydown', onKey)
      others.forEach((c) => c.removeAttribute('inert'))
      if (opener?.isConnected) opener.focus()
    }
  }, [])
  return ref
}
