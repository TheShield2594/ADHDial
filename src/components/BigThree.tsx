import { useState } from 'react'
import { Star } from 'lucide-react'
import { useStore, type Task } from '../store'
import { toast } from '../lib/toast'
import { dayKey } from '../lib/util'
import { Dialog } from './Dialog'

const short = (t: string) => (t.length > 40 ? `${t.slice(0, 38)}…` : t) || 'Untitled'

/** Read at the moment of acting, not render: another tap, or another device, may have filled a slot. */
function bigIsFull(exceptId?: string): boolean {
  const { tasks, settings } = useStore.getState()
  const today = dayKey()
  return tasks.filter((t) => t.plannedFor === today && t.big && t.status !== 'done' && t.id !== exceptId).length >= settings.bigLimit
}

/** Today's Big 3, as the store sees them right now. */
function useBigToday(): Task[] {
  const tasks = useStore((s) => s.tasks)
  const today = dayKey()
  return tasks.filter((t) => t.plannedFor === today && t.big && t.status !== 'done')
}

/**
 * Big 3 is full and she starred one more: never refuse silently. Offer a swap, one tap,
 * with Undo, so choosing what matters stays a choice and never a dead end.
 */
export function SwapBigDialog({ task, onClose }: { task: Task; onClose: () => void }) {
  const big = useBigToday()
  const limit = useStore((s) => s.settings.bigLimit)
  const planForToday = useStore((s) => s.planForToday)
  const updateTask = useStore((s) => s.updateTask)
  const swap = (out: Task) => {
    updateTask(out.id, { big: false })
    planForToday(task.id, true)
    onClose()
    toast(`“${short(task.title)}” is in your Big ${limit}`, () => {
      updateTask(task.id, { big: false })
      // If the slot was filled again since the swap, say so rather than quietly not restoring it.
      if (bigIsFull(out.id)) toast(`Couldn’t put “${short(out.title)}” back: your Big ${limit} is full again.`)
      else planForToday(out.id, true)
    })
  }
  return (
    <Dialog onClose={onClose} className="big-swap">
      <h2>Your Big {limit} is full</h2>
      <p className="muted">
        To make room for “{short(task.title)}”, choose one to move to Also today. It stays on today’s list.
      </p>
      <div className="choice-list">
        {big.map((t) => (
          <button key={t.id} type="button" className="choice" onClick={() => swap(t)}>
            <Star size={16} aria-hidden="true" className="choice-star is-big" />
            <span>{t.title}</span>
            <span className="choice-hint">Swap out</span>
          </button>
        ))}
      </div>
      <button type="button" className="btn btn-ghost" onClick={onClose}>
        Keep my Big {limit}
      </button>
    </Dialog>
  )
}

/** An empty Big 3 slot opens this: today's other tasks, one tap to promote. */
export function PromoteDialog({ tasks, onClose }: { tasks: Task[]; onClose: () => void }) {
  const limit = useStore((s) => s.settings.bigLimit)
  const planForToday = useStore((s) => s.planForToday)
  // The last slot can fill while this is open (another device): then offer the swap instead.
  const [swapFor, setSwapFor] = useState<Task | null>(null)
  if (swapFor) return <SwapBigDialog task={swapFor} onClose={onClose} />
  return (
    <Dialog onClose={onClose} className="big-swap">
      <h2>What matters most today?</h2>
      <p className="muted">Choose one for your Big {limit}. You can change it any time.</p>
      <div className="choice-list">
        {tasks.map((t) => (
          <button
            key={t.id}
            type="button"
            className="choice"
            onClick={() => {
              if (bigIsFull(t.id)) return setSwapFor(t)
              planForToday(t.id, true)
              onClose()
            }}
          >
            <Star size={16} aria-hidden="true" className="choice-star" />
            <span>{t.title}</span>
          </button>
        ))}
      </div>
      <button type="button" className="btn btn-ghost" onClick={onClose}>
        Not now
      </button>
    </Dialog>
  )
}
