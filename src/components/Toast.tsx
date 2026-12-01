import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { useToast } from '../lib/toast'

const SHOW_MS = 7000

/** The single toast. Waits while you hover or focus it, so there's always time to reach Undo. */
export function ToastHost() {
  const t = useToast((s) => s.current)
  const dismiss = useToast((s) => s.dismiss)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const id = t?.id

  const arm = () => {
    if (timer.current) clearTimeout(timer.current)
    if (id !== undefined) timer.current = setTimeout(() => dismiss(id), SHOW_MS)
  }
  const hold = () => {
    if (timer.current) clearTimeout(timer.current)
  }
  useEffect(() => {
    arm()
    return hold
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  return (
    <div className="toast-region" role="status" aria-live="polite">
      {t && (
        <div className="toast" key={t.id} onMouseEnter={hold} onMouseLeave={arm} onFocus={hold} onBlur={arm}>
          <span>{t.message}</span>
          {t.undo && (
            <button
              className="btn btn-sm toast-undo"
              onClick={() => {
                t.undo?.()
                dismiss(t.id)
              }}
            >
              Undo
            </button>
          )}
          <button className="icon-btn subtle" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  )
}
