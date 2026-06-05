import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import api from '../../api/client'
import { Milo, MiloFace, type MiloShape, type MiloTheme } from './MiloArt'
import {
  ACCEPTED_FILES,
  SUGGESTIONS,
  TOOLS,
  executeTool,
  safeSlice,
  type GroqMsg,
  type GroqResponse,
  type HospitalExtraction,
} from './assistant'
import './milo.css'

// ── Public config (replaces the prototype's Tweaks panel) ─────────
type MorphStyle = 'settle' | 'corner' | 'pop'

interface MiloChatBotProps {
  shape?:    MiloShape    // boxy | round | domed
  theme?:    MiloTheme    // ocean | sunset | grape | mint
  morph?:    MorphStyle   // settle | corner | pop
  autoplay?: boolean      // auto-open + greet on first visit
}

// ── Milo's voice, repurposed for the hospital assistant ───────────
const GREETING =
  "Hi, I'm Milo! 👋 I'm your hospital network assistant. Ask me anything, or drop a document to empanel a hospital."

const SEEN_KEY = 'milo_seen' // first-visit autoplay flag

// ── Local display / form types ────────────────────────────────────
interface DisplayMsg {
  role:       'user' | 'assistant'
  text:       string
  isWorking?: boolean
  isDone?:    boolean
}

// Editable form-state for the OCR confirmation card. All strings so the
// inputs stay controlled; numbers/dates are coerced at submit time.
interface PendingHospital {
  name:             string
  address:          string
  city:             string
  state:            string
  pincode:          string
  beds_count:       string
  cashless_enabled: boolean
  empanelled_at:    string
}

const CARD_TEXT_FIELDS: Array<{ key: keyof PendingHospital; label: string }> = [
  { key: 'name',    label: 'Hospital name' },
  { key: 'address', label: 'Address' },
  { key: 'city',    label: 'City' },
  { key: 'state',   label: 'State' },
  { key: 'pincode', label: 'Pincode' },
]

const FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Baloo+2:wght@500;600;700;800&family=Nunito:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&display=swap'

// Load Baloo 2 + Nunito once, only if a matching stylesheet isn't already present.
// Fonts are merely *made available* here; they're applied only inside .milo-dock
// (see milo.css), so host-site typography is untouched.
function ensureFonts() {
  if (typeof document === 'undefined') return
  const already = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
    .some(l => (l as HTMLLinkElement).href.includes('Baloo+2') && (l as HTMLLinkElement).href.includes('Nunito'))
  if (already) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = FONTS_HREF
  document.head.appendChild(link)
}

export default function MiloChatBot({
  shape = 'boxy',
  theme = 'ocean',
  morph = 'corner',
  autoplay = true,
}: MiloChatBotProps) {
  const [open,        setOpen]        = useState(false)
  const [stage,       setStage]       = useState<'intro' | 'chat'>('intro')
  const [displayMsgs, setDisplayMsgs] = useState<DisplayMsg[]>([])
  const [apiMsgs,     setApiMsgs]     = useState<GroqMsg[]>([])
  const [input,       setInput]       = useState('')
  const [isLoading,   setIsLoading]   = useState(false)
  const [pending,     setPending]     = useState<PendingHospital | null>(null)
  const [waveKey,     setWaveKey]     = useState(0)
  const [blink,       setBlink]       = useState(false)

  const scrollRef   = useRef<HTMLDivElement | null>(null)
  const fileRef     = useRef<HTMLInputElement | null>(null)
  const timers      = useRef<number[]>([])
  const introPlayed = useRef(false)
  const queryClient = useQueryClient()

  // ── intro → morph state machine ─────────────────────────────────
  const playIntro = useCallback(() => {
    timers.current.forEach(clearTimeout)
    timers.current = []
    setStage('intro')
    setWaveKey(k => k + 1)
    const t1 = window.setTimeout(() => setStage('chat'), 2200)
    // greet only if the conversation hasn't started yet (replay won't wipe history)
    const t2 = window.setTimeout(
      () => setDisplayMsgs(prev => (prev.length ? prev : [{ role: 'assistant', text: GREETING }])),
      2950,
    )
    timers.current.push(t1, t2)
  }, [])

  const openWidget = useCallback(() => {
    setOpen(true)
    if (!introPlayed.current) {
      introPlayed.current = true
      playIntro()
    } else {
      // already seen the intro this session — drop straight into chat
      setStage('chat')
      setDisplayMsgs(prev => (prev.length ? prev : [{ role: 'assistant', text: GREETING }]))
    }
  }, [playIntro])

  const closeWidget = () => setOpen(false)
  const replay = () => { if (!open) openWidget(); else playIntro() }

  // autoplay — first visit only (persisted in localStorage). The seen-flag is
  // set inside the timer (not in the effect body) so React StrictMode's
  // mount/unmount/remount, which clears the timer, doesn't burn the flag before
  // we ever open.
  useEffect(() => {
    ensureFonts()
    if (!autoplay) return
    if (localStorage.getItem(SEEN_KEY)) return
    const id = window.setTimeout(() => {
      localStorage.setItem(SEEN_KEY, '1')
      openWidget()
    }, 1100)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // clear any pending timers on unmount
  useEffect(() => () => { timers.current.forEach(clearTimeout) }, [])

  // idle blink loop
  useEffect(() => {
    let id: number
    const loop = () => {
      id = window.setTimeout(() => {
        setBlink(true)
        window.setTimeout(() => setBlink(false), 230)
        loop()
      }, 2600 + Math.random() * 3200)
    }
    loop()
    return () => clearTimeout(id)
  }, [])

  // auto-scroll to the newest content — scrollTop, never scrollIntoView
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [displayMsgs, isLoading, pending])

  // ── chat: Groq agentic loop (the assistant "brain") ─────────────
  async function sendMessage(text: string) {
    const trimmed = text.trim()
    if (!trimmed || isLoading) return

    setInput('')
    setDisplayMsgs(prev => [...prev, { role: 'user', text: trimmed }])

    let currentMsgs: GroqMsg[] = [...apiMsgs, { role: 'user', content: trimmed }]
    setIsLoading(true)

    try {
      // Agentic loop — keep calling the assistant until it stops requesting
      // tools or we hit MAX_TOOL_ROUNDS (safety cap against runaway loops).
      const MAX_TOOL_ROUNDS = 5
      let isMutation   = false
      let workingShown = false
      let finalText: string | null = null

      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const { data } = await api.post<GroqResponse>('/ai/chat', {
          tools:    TOOLS,
          messages: safeSlice(currentMsgs, 20),
        })

        const choice = data.choices[0]

        if (choice.finish_reason !== 'tool_calls') {
          finalText = choice.message.content ?? ''
          currentMsgs = [...currentMsgs, { role: 'assistant', content: finalText }]
          break
        }

        const toolCalls = choice.message.tool_calls
        if (!toolCalls?.length) break

        currentMsgs = [...currentMsgs, choice.message]

        if (!workingShown) {
          setDisplayMsgs(prev => [...prev, { role: 'assistant', text: '⚙ Working…', isWorking: true }])
          workingShown = true
        }

        const toolResults: GroqMsg[] = []
        for (const toolCall of toolCalls) {
          const toolName = toolCall.function.name
          try {
            const toolInput = JSON.parse(toolCall.function.arguments) as Record<string, unknown>
            const { result, isMutation: mut } = await executeTool(toolName, toolInput, queryClient)
            if (mut) isMutation = true
            toolResults.push({ role: 'tool', tool_call_id: toolCall.id, content: JSON.stringify(result) })
          } catch (err) {
            const content = err instanceof SyntaxError
              ? `Invalid JSON in tool arguments — please resend with valid JSON. ` +
                `Argument string values must not contain raw newlines. Parse error: ${err.message}`
              : `Error: ${err instanceof Error ? err.message : 'unknown error'}`
            toolResults.push({ role: 'tool', tool_call_id: toolCall.id, content })
          }
        }
        currentMsgs = [...currentMsgs, ...toolResults]
      }

      setDisplayMsgs(prev => {
        const withoutWorking = prev.filter(m => !m.isWorking)
        const text = finalText ?? 'Done. The changes have been applied.'
        return [...withoutWorking, { role: 'assistant', text, isDone: isMutation }]
      })
      setApiMsgs(currentMsgs)
      setWaveKey(k => k + 1)
    } catch (err) {
      const axiosDetail = (err as { response?: { data?: { detail?: string } } }).response?.data?.detail
      const msg = axiosDetail || (err instanceof Error ? err.message : 'Unknown error')
      setDisplayMsgs(prev => [
        ...prev.filter(m => !m.isWorking),
        { role: 'assistant', text: `Sorry, something went wrong: ${msg}` },
      ])
    } finally {
      setIsLoading(false)
    }
  }

  // ── doc upload → OCR + parse → confirmation card ────────────────
  async function handleFile(file: File) {
    if (isLoading) return
    setIsLoading(true)
    setPending(null)
    setDisplayMsgs(prev => [
      ...prev,
      { role: 'user',      text: `📎 ${file.name}` },
      { role: 'assistant', text: '📄 Reading document…', isWorking: true },
    ])

    try {
      const form = new FormData()
      form.append('file', file)
      const { data } = await api.post<{ extraction: HospitalExtraction }>('/documents/parse', form)
      const e = data.extraction
      const validDate = e.empanelled_at && /^\d{4}-\d{2}-\d{2}$/.test(e.empanelled_at)

      setDisplayMsgs(prev => prev.filter(m => !m.isWorking))
      setPending({
        name:             e.name    ?? '',
        address:          e.address ?? '',
        city:             e.city    ?? '',
        state:            e.state   ?? '',
        pincode:          e.pincode ?? '',
        beds_count:       e.beds_count != null ? String(e.beds_count) : '',
        cashless_enabled: e.cashless_enabled ?? false,
        empanelled_at:    validDate ? e.empanelled_at! : new Date().toISOString().slice(0, 10),
      })
    } catch (err) {
      const axiosDetail = (err as { response?: { data?: { detail?: string } } }).response?.data?.detail
      const msg = axiosDetail || (err instanceof Error ? err.message : 'Unknown error')
      setDisplayMsgs(prev => [
        ...prev.filter(m => !m.isWorking),
        { role: 'assistant', text: `Couldn't read that document: ${msg}` },
      ])
    } finally {
      setIsLoading(false)
    }
  }

  function pendingIsComplete(p: PendingHospital): boolean {
    return Boolean(
      p.name.trim() && p.address.trim() && p.city.trim() && p.state.trim() &&
      p.pincode.trim() && p.empanelled_at && Number(p.beds_count) > 0,
    )
  }

  async function confirmEmpanel() {
    if (!pending || !pendingIsComplete(pending)) return
    setIsLoading(true)
    try {
      await api.post('/hospitals/', {
        name:             pending.name.trim(),
        address:          pending.address.trim(),
        city:             pending.city.trim(),
        state:            pending.state.trim(),
        pincode:          pending.pincode.trim(),
        beds_count:       Number(pending.beds_count),
        cashless_enabled: pending.cashless_enabled,
        empanelled_at:    pending.empanelled_at,
      })
      queryClient.invalidateQueries({ queryKey: ['hospitals'] })
      const name = pending.name.trim()
      setPending(null)
      setDisplayMsgs(prev => [...prev, { role: 'assistant', text: `Empanelled ${name}.`, isDone: true }])
    } catch (err) {
      const axiosDetail = (err as { response?: { data?: { detail?: string } } }).response?.data?.detail
      const msg = axiosDetail || (err instanceof Error ? err.message : 'Unknown error')
      setDisplayMsgs(prev => [...prev, { role: 'assistant', text: `Couldn't empanel: ${msg}` }])
    } finally {
      setIsLoading(false)
    }
  }

  const send = () => sendMessage(input)
  const showSuggestions =
    stage === 'chat' && !pending && !isLoading && !displayMsgs.some(m => m.role === 'user')

  return (
    <div className="milo-dock" data-open={open ? '1' : '0'} data-stage={stage} data-morph={morph}>

      {/* launcher bubble */}
      <div className="milo-bubble-wrap">
        <button className="milo-bubble" onClick={openWidget} aria-label="Chat with Milo">
          <span className="milo-bubble__ring" />
          <span className="milo-bubble__dot" />
          <MiloFace theme={theme} shape={shape} blink={blink} />
        </button>
        <div className="milo-tip">Hi, I'm Milo! 👋</div>
      </div>

      {/* widget panel */}
      <div className="milo-panel" role="dialog" aria-label="Milo assistant" aria-modal="false">
        <div className="milo-cape-bg" />

        <div
          className="milo-avatar"
          onClick={() => stage === 'chat' && setWaveKey(k => k + 1)}
          style={{ cursor: stage === 'chat' ? 'pointer' : 'default' }}
        >
          <div className="milo-avatar__plate" />
          <Milo theme={theme} shape={shape} waving waveKey={waveKey} blink={blink} />
        </div>

        <div className="milo-hello">
          <h3>Hi, I'm Milo!</h3>
          <p>Your hospital network assistant</p>
        </div>

        <div className="milo-headinfo">
          <h4>Milo</h4>
          <div className="stat"><i /> Online · here to help</div>
        </div>

        <div className="milo-headbtns">
          <button className="milo-iconbtn" title="Replay greeting" onClick={replay} aria-label="Replay greeting">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>
          </button>
          <button className="milo-iconbtn" title="Close" onClick={closeWidget} aria-label="Close chat">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        {/* chat body */}
        <div className="milo-body">
          <div className="milo-scroll" ref={scrollRef}>
            {displayMsgs.map((m, i) => (
              <div key={i} className={`msg msg--${m.role === 'user' ? 'me' : 'bot'}`}>
                {m.role === 'assistant' && (
                  <div className="msg__ava"><MiloFace theme={theme} shape={shape} /></div>
                )}
                <div className={`msg__bub${m.isWorking ? ' msg__bub--working' : ''}`}>
                  {m.text}
                  {m.isDone && <span className="milo-done">✓ Done</span>}
                </div>
              </div>
            ))}

            {/* OCR confirmation card — review/edit before empanelling */}
            {pending && (
              <div className="milo-card">
                <div className="milo-card__title">
                  Ready to empanel{pending.name.trim() ? ` ${pending.name.trim()}` : ' this hospital'}
                  {Number(pending.beds_count) > 0 ? ` with ${pending.beds_count} beds?` : '?'}
                </div>
                <div className="milo-card__hint">Review the details below — fill in anything missing.</div>

                {CARD_TEXT_FIELDS.map(({ key, label }) => (
                  <label key={key} className="milo-field">
                    {label}
                    <input
                      type="text"
                      value={pending[key] as string}
                      onChange={e => setPending(p => (p ? { ...p, [key]: e.target.value } : p))}
                    />
                  </label>
                ))}

                <div className="milo-card__row">
                  <label className="milo-field">
                    Beds
                    <input
                      type="number"
                      min={1}
                      value={pending.beds_count}
                      onChange={e => setPending(p => (p ? { ...p, beds_count: e.target.value } : p))}
                    />
                  </label>
                  <label className="milo-field">
                    Empanelled on
                    <input
                      type="date"
                      value={pending.empanelled_at}
                      onChange={e => setPending(p => (p ? { ...p, empanelled_at: e.target.value } : p))}
                    />
                  </label>
                </div>

                <label className="milo-check">
                  <input
                    type="checkbox"
                    checked={pending.cashless_enabled}
                    onChange={e => setPending(p => (p ? { ...p, cashless_enabled: e.target.checked } : p))}
                  />
                  Cashless enabled
                </label>

                <div className="milo-card__btns">
                  <button
                    className="milo-btn milo-btn--primary"
                    onClick={confirmEmpanel}
                    disabled={isLoading || !pendingIsComplete(pending)}
                  >
                    Confirm
                  </button>
                  <button className="milo-btn milo-btn--ghost" onClick={() => setPending(null)} disabled={isLoading}>
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* typing indicator while waiting on the first reply */}
            {isLoading && !displayMsgs.some(m => m.isWorking) && (
              <div className="msg msg--bot">
                <div className="msg__ava"><MiloFace theme={theme} shape={shape} /></div>
                <div className="msg__bub" style={{ padding: 0 }}>
                  <div className="typing"><i /><i /><i /></div>
                </div>
              </div>
            )}

            {/* quick-start suggestions (until the first user turn) */}
            {showSuggestions && (
              <div className="milo-suggest">
                <div className="milo-suggest__lbl">Try asking</div>
                <div className="milo-suggest__row">
                  {SUGGESTIONS.map(s => (
                    <button key={s} className="milo-chip" onClick={() => sendMessage(s)}>{s}</button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* input row */}
          <div className="milo-input">
            <input
              ref={fileRef}
              type="file"
              accept={ACCEPTED_FILES}
              style={{ display: 'none' }}
              onChange={e => {
                const f = e.target.files?.[0]
                if (f) handleFile(f)
                e.target.value = '' // allow re-uploading the same file
              }}
            />
            <button
              className="milo-clip"
              onClick={() => fileRef.current?.click()}
              disabled={isLoading}
              aria-label="Upload document"
              title="Upload a PDF or image to empanel a hospital"
            >
              📎
            </button>
            <input
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) send() }}
              placeholder="Tell Milo how I can help…"
              disabled={isLoading}
              aria-label="Message Milo"
            />
            <button className="milo-send" onClick={send} disabled={isLoading || !input.trim()} aria-label="Send">
              <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l11 2-11 2z" /></svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
