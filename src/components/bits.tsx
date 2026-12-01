import { BatteryFull, BatteryLow, BatteryMedium } from 'lucide-react'
import type { Energy } from '../store'

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="var(--logo-tile)" />
      <circle cx="32" cy="32" r="19" fill="none" stroke="var(--logo-ring)" strokeWidth="6" />
      <path d="M32 13 A19 19 0 1 1 15.5 41.5" fill="none" stroke="var(--logo-arc)" strokeWidth="6" strokeLinecap="round" />
      <circle cx="32" cy="32" r="6" fill="var(--logo-dot)" />
    </svg>
  )
}

export const ENERGY: Record<Energy, { label: string; hint: string; Icon: typeof BatteryLow }> = {
  low: { label: 'Low', hint: 'Easy, mindless, small', Icon: BatteryLow },
  medium: { label: 'Medium', hint: 'Some focus needed', Icon: BatteryMedium },
  high: { label: 'High', hint: 'Deep, hard, creative', Icon: BatteryFull },
}

export function EnergyChip({ energy }: { energy: Energy }) {
  const { label, Icon } = ENERGY[energy]
  return (
    <span className={`chip energy-${energy}`} title={`${label} energy`}>
      <Icon size={13} /> {label}
    </span>
  )
}

export function EnergyPicker({
  value,
  onChange,
  showHint = false,
  allowNone = false,
}: {
  value: Energy | null
  onChange: (e: Energy | null) => void
  showHint?: boolean
  allowNone?: boolean
}) {
  const keys = Object.keys(ENERGY) as Energy[]
  const focusIdx = value ? keys.indexOf(value) : 0
  // Standard radio-group keyboard: one tab stop, arrows move and select.
  const onKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    const d = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 0
    if (!d) return
    ev.preventDefault()
    const next = keys[(focusIdx + d + keys.length) % keys.length]
    onChange(next)
    ;(ev.currentTarget.querySelector(`[data-energy="${next}"]`) as HTMLElement | null)?.focus()
  }
  return (
    <div className="seg" role="radiogroup" aria-label="Energy" onKeyDown={onKeyDown}>
      {keys.map((e, i) => {
        const { label, hint, Icon } = ENERGY[e]
        const on = value === e
        return (
          <button
            key={e}
            type="button"
            role="radio"
            data-energy={e}
            aria-checked={on}
            tabIndex={i === focusIdx ? 0 : -1}
            className={`seg-btn energy-${e} ${on ? 'on' : ''}`}
            // clicking the selected option again clears it, where clearing is allowed
            onClick={() => onChange(on && allowNone ? null : e)}
          >
            <Icon size={16} />
            <span>
              {label}
              {showHint && <small>{hint}</small>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function Empty({ emoji, title, children }: { emoji: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-emoji" aria-hidden="true">
        {emoji}
      </div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  )
}

export function Ring({ value, size = 22, stroke = 3 }: { value: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} className="ring" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--success)"
        strokeWidth={stroke}
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.min(1, value))}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  )
}
