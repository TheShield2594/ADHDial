import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Voice dump: talk, and each pause becomes a line. Uses the browser's own speech recognition
 * (Web Speech API) where it exists; elsewhere the mic button simply isn't shown.
 */

interface Alternative {
  transcript: string
}
interface Result {
  readonly isFinal: boolean
  readonly length: number
  [i: number]: Alternative
}
interface ResultEvent {
  readonly resultIndex: number
  readonly results: { readonly length: number; [i: number]: Result }
}
interface Recognition {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((e: ResultEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type RecognitionCtor = new () => Recognition

const ctor = (): RecognitionCtor | undefined => {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export const voiceSupported = () => typeof window !== 'undefined' && !!ctor()

const PROBLEMS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked for ADHDial. You can allow it in your browser’s site settings.',
  'service-not-allowed': 'Voice isn’t available in this browser right now.',
  'audio-capture': 'No microphone found.',
  network: 'Voice needs a connection in this browser. Typing works offline.',
}

/**
 * `onLine` is called with each phrase once she pauses. `interim` is what's being heard right
 * now, to show as it forms. Listening carries on through pauses until she taps stop.
 */
export function useDictation(onLine: (text: string) => void) {
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [problem, setProblem] = useState('')
  const rec = useRef<Recognition | null>(null)
  const want = useRef(false)
  const cb = useRef(onLine)
  useEffect(() => {
    cb.current = onLine
  }, [onLine])

  const stop = useCallback(() => {
    want.current = false
    rec.current?.stop()
    setListening(false)
    setInterim('')
  }, [])

  const start = useCallback(() => {
    const C = ctor()
    if (!C || want.current) return
    setProblem('')
    const r = new C()
    r.continuous = true
    r.interimResults = true
    r.lang = navigator.language || 'en-US'
    r.onresult = (e) => {
      if (rec.current !== r) return // an earlier session still winding down
      let heard = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        const text = res[0]?.transcript.trim() ?? ''
        if (res.isFinal) {
          if (text) cb.current(text)
        } else heard += `${res[0]?.transcript ?? ''}`
      }
      setInterim(heard.trim())
    }
    r.onerror = (e) => {
      if (rec.current !== r) return
      if (e.error === 'no-speech' || e.error === 'aborted') return // a quiet moment isn't a problem
      want.current = false
      setProblem(PROBLEMS[e.error] ?? 'Voice stopped. Tap the mic to try again.')
    }
    // Some browsers end after a pause or a minute; keep going until she says stop.
    r.onend = () => {
      if (rec.current !== r) return // a stopped session never restarts itself
      setInterim('')
      if (want.current) {
        try {
          r.start()
          return
        } catch {
          /* fall through: stopped */
        }
      }
      want.current = false
      setListening(false)
    }
    rec.current = r
    want.current = true
    try {
      r.start()
      setListening(true)
    } catch {
      want.current = false
      setProblem('Voice couldn’t start. Tap the mic to try again.')
    }
  }, [])

  // Never leave the microphone on after the box closes.
  useEffect(
    () => () => {
      want.current = false
      rec.current?.abort()
    },
    [],
  )

  return { supported: voiceSupported(), listening, interim, problem, start, stop, toggle: listening ? stop : start }
}
