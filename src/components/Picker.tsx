import { useState } from 'react'
import { Dices, Play } from 'lucide-react'
import { addDays, pickPool } from '../../shared/model'
import { getData, useStore, type Energy, type Task } from '../store'
import { go, useUI } from '../lib/nav'
import { useFocus } from '../lib/focus'
import { useNow } from '../lib/now'
import { clockIn, dayKey, fmtMinutes, pick } from '../lib/util'
import { Dialog } from './Dialog'

/** One plain line on why this one came up, so the pick feels chosen, not random. */
function reason(t: Task, today: string, energy: Energy | null): string {
  if (t.status === 'doing') return 'You’ve already started it.'
  if (energy && t.energy === energy) return `Matches your ${energy} battery.`
  if (t.big) return 'It’s one of today’s Big 3.'
  if (t.due && t.due <= addDays(today, 1)) return t.due <= today ? 'It’s due today.' : 'It’s due tomorrow.'
  if (energy === 'low' && (t.estimate ?? 99) <= 15) return 'Small enough for a low-battery moment.'
  if (t.plannedFor === today) return 'It’s on today’s plan.'
  return 'A good next one from Up next.'
}

/**
 * "Pick for me": a random one of the few best-ranked tasks, ranked exactly like the assistant's
 * suggest_next. Today's plan first; when nothing is planned, Up next. Rendered once, in the
 * shell, so Today, the palette and the capture button all open the same thing.
 */
export function PickerHost() {
  const picking = useUI((s) => s.picking)
  const setPicking = useUI((s) => s.setPicking)
  if (!picking) return null
  return <Picker onClose={() => setPicking(false)} />
}

function Picker({ onClose }: { onClose: () => void }) {
  const setFocusTask = useFocus((s) => s.setTask)
  // A running block keeps its task, so a pick can't replace it mid-block.
  const inBlock = useStore((s) => s.focus?.phase === 'focus')
  const blockId = useStore((s) => s.focus?.taskId ?? null)
  const blockTitle = useStore((s) => s.tasks.find((t) => t.id === s.focus?.taskId)?.title)
  // Ticks while open, so the day and "done by" stay current.
  const now = useNow()
  const today = dayKey(new Date(now))
  const energy = useStore((s) => s.checkIns[today]?.energy ?? null)
  const choose = (not?: string) => {
    const pool = pickPool(getData(), today, energy)
    return pick(pool.length > 1 ? pool.filter((t) => t.id !== not) : pool)
  }
  const [choice, setChoice] = useState<Task | undefined>(() => choose())
  if (!choice)
    return (
      <Dialog onClose={onClose}>
        <h2>Nothing on deck</h2>
        <p className="muted">Nothing is ready to pick from yet. Add something for today, or enjoy the free time.</p>
        <button className="btn" onClick={onClose}>
          OK
        </button>
      </Dialog>
    )
  const step = choice.steps.find((s) => !s.done)
  const midBlock = inBlock && blockId !== choice.id
  const left = choice.estimate != null ? Math.max(5, choice.estimate - choice.spent) : null
  return (
    <Dialog onClose={onClose} className="pick">
      <p className="eyebrow">How about…</p>
      <h2>{choice.title}</h2>
      <p className="pick-why">{reason(choice, today, energy)}</p>
      {left != null && (
        <p className="muted small">
          ~{fmtMinutes(left)} · done by {clockIn(left)}
        </p>
      )}
      {step && <p className="muted">First tiny step: {step.text}</p>}
      {midBlock && (
        <p className="muted small">
          You’re mid-block{blockTitle ? ` on “${blockTitle}”` : ''}. Finish or stop that block, then this one is next.
        </p>
      )}
      <div className="row gap wrap center">
        {midBlock ? (
          <button
            className="btn btn-primary"
            onClick={() => {
              onClose()
              go('focus')
            }}
          >
            <Play size={16} /> Back to the block
          </button>
        ) : (
          <button
            className="btn btn-primary"
            onClick={() => {
              setFocusTask(choice.id)
              onClose()
              go('focus')
            }}
          >
            <Play size={16} /> Let’s go
          </button>
        )}
        <button className="btn" onClick={() => setChoice(choose(choice.id))}>
          <Dices size={16} /> Another
        </button>
        <button className="btn btn-ghost" onClick={onClose}>
          Not now
        </button>
      </div>
    </Dialog>
  )
}
