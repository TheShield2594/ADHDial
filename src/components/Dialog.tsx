import { useEffect, useId } from 'react'
import { useDialog } from '../lib/dialog'

/** Accessible modal: labelled by its first heading, focus-trapped, Escape/backdrop close when `onClose` is given. */
export function Dialog({ onClose, className = '', children }: { onClose?: () => void; className?: string; children: React.ReactNode }) {
  const ref = useDialog<HTMLDivElement>(onClose)
  const id = useId()
  // The first heading names the dialog for screen readers.
  useEffect(() => {
    const h = ref.current?.querySelector('h2')
    if (h && !h.id) h.id = id
  }, [ref, id])
  return (
    <div className="modal-wrap" onClick={onClose}>
      <div
        ref={ref}
        className={`modal ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )
}
