import confetti from 'canvas-confetti'
import { useStore } from '../store'

let ctx: AudioContext | null = null
let noise: { src: AudioBufferSourceNode; gain: GainNode } | null = null

function audio(): AudioContext {
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** Brown noise generated in-browser (no assets). Many ADHD folks find low, steady noise helps focus. */
export function startNoise(volume = 0.25) {
  if (noise) return
  const ac = audio()
  const len = ac.sampleRate * 4
  const buf = ac.createBuffer(1, len, ac.sampleRate)
  const data = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1
    last = (last + 0.02 * white) / 1.02
    data[i] = last * 3.5
  }
  const src = ac.createBufferSource()
  src.buffer = buf
  src.loop = true
  const gain = ac.createGain()
  gain.gain.value = 0
  gain.gain.linearRampToValueAtTime(volume, ac.currentTime + 1.5)
  src.connect(gain).connect(ac.destination)
  src.start()
  noise = { src, gain }
}

export function stopNoise() {
  if (!noise || !ctx) return
  const { src, gain } = noise
  gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.8)
  setTimeout(() => src.stop(), 900)
  noise = null
}

export const noiseOn = () => noise !== null

/**
 * Soft chime for transitions — gentle, not alarming. `anchor` is a single low note for the time
 * anchor and long-focus nudge; in Calm mode it's quieter still.
 */
export function chime(kind: 'start' | 'end' | 'warn' | 'anchor' = 'end') {
  const { sound, calm } = useStore.getState().settings
  if (!sound) return
  const ac = audio()
  const notes = kind === 'start' ? [523.25, 659.25] : kind === 'warn' ? [440] : kind === 'anchor' ? [392, 523.25] : [659.25, 523.25, 783.99]
  const peak = kind === 'anchor' ? (calm ? 0.06 : 0.1) : 0.18
  notes.forEach((f, i) => {
    const o = ac.createOscillator()
    const g = ac.createGain()
    o.type = 'sine'
    o.frequency.value = f
    const t = ac.currentTime + i * 0.18
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(peak, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2)
    o.connect(g).connect(ac.destination)
    o.start(t)
    o.stop(t + 1.3)
  })
}

/**
 * A small dopamine hit for finishing. An ordinary task gets a small burst right where it was
 * ticked; a Big 3 task (or a finished review) gets the full spread. Calm mode and reduced
 * motion swap it for nothing.
 */
export function celebrate(big = false, from?: Element) {
  const calm = useStore.getState().settings.calm
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (calm || reduce) return
  // the scheme's own (muted) colours, so a celebration never turns into a strobe
  const colors = ['--accent', '--success', '--warn', '--effort'].map((v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim()).filter(Boolean)
  if (!colors.length) return
  const r = from?.getBoundingClientRect()
  if (!big) {
    confetti({
      particleCount: 16,
      spread: 55,
      startVelocity: 13,
      gravity: 1.3,
      ticks: 70,
      scalar: 0.7,
      origin: r ? { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight } : { y: 0.7 },
      colors,
      disableForReducedMotion: true,
    })
    return
  }
  confetti({
    particleCount: 140,
    spread: 100,
    startVelocity: 45,
    origin: { y: 0.7 },
    colors,
    disableForReducedMotion: true,
  })
}
