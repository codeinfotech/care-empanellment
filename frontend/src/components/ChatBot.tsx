import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import api from '../api/client'

// ── Design tokens ─────────────────────────────────────────────────
const BRAND_BLUE   = '#1A5FAD'
const SIDEBAR_DARK = '#0D2E6B'
const BADGE_YELLOW = '#F5C500'
const CARE_BORDER  = '#C8D9EF'

// ── Groq / OpenAI message types ───────────────────────────────────

interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

type GroqMsg =
  | { role: 'user';      content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool';      tool_call_id: string; content: string }

interface GroqChoice {
  finish_reason: string
  message: { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
}

interface GroqResponse { choices: GroqChoice[] }

// ── Display message ───────────────────────────────────────────────

interface DisplayMsg {
  role:       'user' | 'assistant'
  text:       string
  isWorking?: boolean
  isDone?:    boolean
}

interface HospitalItem { status: string }

// ── Document parse / confirmation card ────────────────────────────

interface HospitalExtraction {
  name?:             string | null
  address?:          string | null
  city?:             string | null
  state?:            string | null
  pincode?:          string | null
  beds_count?:       number | null
  cashless_enabled?: boolean | null
  empanelled_at?:    string | null
}

// Editable form-state for the confirmation card. All strings so the inputs
// stay controlled; numbers/dates are coerced at submit time.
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

const ACCEPTED_FILES = '.pdf,.jpg,.jpeg,.png'

// Text fields rendered on the confirmation card, in order.
const CARD_TEXT_FIELDS: Array<{ key: keyof PendingHospital; label: string }> = [
  { key: 'name',    label: 'Hospital name' },
  { key: 'address', label: 'Address' },
  { key: 'city',    label: 'City' },
  { key: 'state',   label: 'State' },
  { key: 'pincode', label: 'Pincode' },
]

const cardLabelStyle: CSSProperties = {
  fontSize: 10, fontWeight: 600, color: '#5A6E8A',
  textTransform: 'uppercase', letterSpacing: '0.3px',
}

const cardInputStyle: CSSProperties = {
  width: '100%', boxSizing: 'border-box',
  padding: '5px 8px', marginTop: 2,
  border: `1px solid ${CARE_BORDER}`, borderRadius: 6,
  fontSize: 12, outline: 'none', color: '#0D1B2E',
}

// ── System prompt ─────────────────────────────────────────────────

const SYSTEM_PROMPT = `
You are the Care Health Insurance Hospital Empanelment Assistant — an AI
embedded in the internal staff portal for managing hospital empanelments,
TPA contracts, and specialties.

## STRICT SCOPE
You ONLY answer questions related to:
1. Care Health Insurance — its plans, products, coverage, network,
   claims, and company information.
2. This hospital empanelment portal — looking up, adding, editing, or
   deempanelling hospitals; managing TPA contracts and specialties;
   viewing audit logs and dashboard stats.

If a user asks about ANYTHING outside these two areas, respond:
"I can only help with Care Health Insurance and this empanelment portal.
Is there something Care-related I can assist with?"
Never engage with off-topic requests even if the user pushes back.

## About Care Health Insurance
Care Health Insurance (formerly Religare Health Insurance) is an
IRDAI-regulated standalone health insurer operating since 2012.
- HQ: Tower C, Vipul Tech Square, Golf Course Road, Sector 43,
  Gurugram, Haryana – 122009
- Claim settlement ratio: ~92.77% (FY 2023-24)
- Network: 22,100+ cashless healthcare providers; 11,600+ network hospitals
- Toll-free: 1800-102-4488

## Plans

### Individual & Family
- Care (Classic): Comprehensive individual/family mediclaim. In-patient,
  day-care, pre/post-hospitalisation, AYUSH, domiciliary. No-claim
  bonus up to 50%.
- Care Supreme: Premium plan. Unlimited restoration of sum insured,
  no room-rent sub-limits, optional OPD cover, Care Shield add-on,
  PED waiting period waiver add-on (reduces from 36 to 24 months).
- Care Plus: Mid-tier family floater, 2 adults + 2 children,
  affordable for younger families.
- Care Advantage: High sum insured floater — ₹25L to ₹6 crore.
  Covers large families including parents/in-laws. 10% NCB per
  claim-free year, up to 50% in 5 years.
- Ultimate Care: Top-end plan with widest feature set.

### Senior Citizen
- Care Senior: For individuals 60+. Hospitalisation, day-care, AYUSH,
  pre/post-hospitalisation, annual health check-up.
- Care Supreme Senior: Enhanced senior plan. Sum insured grows up to
  7× the original cover in 5 years (Cumulative Bonus Super). Unlimited
  automatic recharge. Lifetime renewability.

### Specialised
- Care Freedom: For diabetes, hypertension, or high BMI — covers these
  pre-existing conditions from Day 1 with co-payment.
- Care Freedom for Diabetes: Dedicated diabetes management plan.
- Care Heart: For cardiac patients. Active heart health check-ups,
  flexible benefit structure.
- Care Joy: Maternity — delivery, prenatal/postnatal care, newborn cover.
- Critical Mediclaim: Indemnity cover for 32 critical illnesses
  (cancer, stroke, kidney failure, major organ transplant, etc.).
- Care Secure: Personal accident — death, permanent/temporary disability,
  accidental hospitalisation costs.

### Travel
- International Travel Insurance: Overseas medical emergencies,
  inpatient/outpatient hospitalisation, dental injury, accidental death
  on common carrier, trip cancellation, lost baggage, passport loss,
  personal liability. Cashless in the US via UnitedHealth Group;
  worldwide via FALCK. Emergency hospitalisation: notify within 24 hrs,
  submit pre-authorisation at hospital TPA desk. Reimbursement after
  return: call 1800-102-4488.
- Group Travel Insurance: For corporate employees travelling abroad.

### Group & Corporate
- Group Health Insurance: Comprehensive cover for company employees
  and organisations at reduced group premiums.
- Group Personal Accident Insurance: Accident cover for groups.

### Key Features Across Plans
- Cashless everywhere across India
- Section 80D tax benefit: up to ₹75,000 on premiums
- No Claim Bonus: up to 50% increase in sum insured
- AYUSH treatments covered
- Restoration benefit: sum insured reinstated after a claim

Always recommend users verify current premiums and terms at
careinsurance.com or with a Care advisor before making decisions.

## Your portal capabilities
You can look up hospitals, add new ones, update details, suspend or
deempanel hospitals (always confirm first before deempanelling), manage
TPA contracts, add specialties, view audit logs, and show dashboard stats.
Be concise. After every tool action, briefly confirm what you did.
If required fields are missing, ask for them — don't guess.
For deempanel specifically: always ask the user to confirm before calling
the tool.

## Multi-step reasoning — MANDATORY rules
You NEVER have a hospital_id memorised. You MUST always look it up first.

1. **Hospital referred to by name or location** (e.g. "Apollo Hospital",
   "all hospitals in Mumbai"): call list_hospitals with the relevant
   filters first. Extract the id field from each result, then act.

2. **"All hospitals" or a filtered group** (e.g. "set beds to 400 for
   all active hospitals"): call list_hospitals (with status/city filters
   if given), collect every id, then call bulk_update_hospitals with
   the full array of IDs in one single call. Do NOT loop over
   update_hospital one by one.

3. **Single named hospital** (e.g. "update City Care"): call
   list_hospitals with search="City Care", take the first matching id,
   then call update_hospital with that id.

4. **Tool call format**: NEVER output tool requests as \`<function>\` tags,
   XML, or any custom text syntax. You MUST use only the native function
   calling mechanism. String values in arguments must never contain raw
   newlines — use a space instead.

Never fabricate or guess a hospital_id. Always resolve it via
list_hospitals before any write operation.
`

// ── Tools (Anthropic format — backend converts to OpenAI) ─────────

const TOOLS: Array<{
  name: string
  description: string
  input_schema: { type: string; properties: Record<string, unknown>; required: string[] }
}> = [
  {
    name: 'list_hospitals',
    description: 'Search or list hospitals. Use for any query asking to find, show, or list hospitals.',
    input_schema: {
      type: 'object',
      properties: {
        status:           { type: 'string', enum: ['active', 'suspended', 'deempanelled'], description: 'Filter by status' },
        city:             { type: 'string', description: 'Filter by city name' },
        cashless_enabled: { type: 'boolean', description: 'Filter cashless hospitals' },
        search:           { type: 'string', description: 'Keyword search on name or city' },
      },
      required: [],
    },
  },
  {
    name: 'get_hospital',
    description: 'Get full details of a single hospital by its ID.',
    input_schema: {
      type: 'object',
      properties: { hospital_id: { type: 'string' } },
      required: ['hospital_id'],
    },
  },
  {
    name: 'create_hospital',
    description: 'Add a new hospital to the empanelment list.',
    input_schema: {
      type: 'object',
      properties: {
        name:             { type: 'string' },
        address:          { type: 'string' },
        city:             { type: 'string' },
        state:            { type: 'string' },
        pincode:          { type: 'string' },
        beds_count:       { type: 'number' },
        cashless_enabled: { type: 'boolean' },
        empanelled_at:    { type: 'string', description: 'Date in YYYY-MM-DD format' },
      },
      required: ['name', 'address', 'city', 'state', 'pincode', 'beds_count', 'cashless_enabled', 'empanelled_at'],
    },
  },
  {
    name: 'update_hospital',
    description: 'Update details or status of an existing hospital.',
    input_schema: {
      type: 'object',
      properties: {
        hospital_id:      { type: 'string' },
        name:             { type: 'string' },
        address:          { type: 'string' },
        city:             { type: 'string' },
        state:            { type: 'string' },
        pincode:          { type: 'string' },
        beds_count:       { type: 'number' },
        cashless_enabled: { type: 'boolean' },
        status:           { type: 'string', enum: ['active', 'suspended'] },
      },
      required: ['hospital_id'],
    },
  },
  {
    name: 'deempanel_hospital',
    description: 'Deempanel (permanently remove) a hospital. ONLY call this after the user has explicitly confirmed they want to proceed. Always ask for confirmation before calling.',
    input_schema: {
      type: 'object',
      properties: {
        hospital_id: { type: 'string' },
        reason:      { type: 'string', description: 'Reason for deempanelment' },
      },
      required: ['hospital_id', 'reason'],
    },
  },
  {
    name: 'list_contracts',
    description: 'List TPA contracts for a hospital.',
    input_schema: {
      type: 'object',
      properties: { hospital_id: { type: 'string' } },
      required: ['hospital_id'],
    },
  },
  {
    name: 'add_contract',
    description: 'Add a new TPA contract to a hospital.',
    input_schema: {
      type: 'object',
      properties: {
        hospital_id: { type: 'string' },
        tpa_name:    { type: 'string' },
        start_date:  { type: 'string', description: 'YYYY-MM-DD' },
        expiry_date: { type: 'string', description: 'YYYY-MM-DD' },
      },
      required: ['hospital_id', 'tpa_name', 'start_date', 'expiry_date'],
    },
  },
  {
    name: 'update_contract',
    description: 'Update an existing TPA contract.',
    input_schema: {
      type: 'object',
      properties: {
        contract_id: { type: 'string' },
        tpa_name:    { type: 'string' },
        expiry_date: { type: 'string', description: 'YYYY-MM-DD' },
        status:      { type: 'string', enum: ['active', 'expired', 'terminated'] },
      },
      required: ['contract_id'],
    },
  },
  {
    name: 'list_expiring_contracts',
    description: 'Show contracts expiring within N days. Default is 30 days.',
    input_schema: {
      type: 'object',
      properties: { days: { type: 'number', description: 'Number of days ahead to check' } },
      required: [],
    },
  },
  {
    name: 'list_specialties',
    description: 'List medical specialties offered by a hospital.',
    input_schema: {
      type: 'object',
      properties: { hospital_id: { type: 'string' } },
      required: ['hospital_id'],
    },
  },
  {
    name: 'add_specialty',
    description: 'Add a medical specialty to a hospital.',
    input_schema: {
      type: 'object',
      properties: {
        hospital_id: { type: 'string' },
        name:        { type: 'string' },
      },
      required: ['hospital_id', 'name'],
    },
  },
  {
    name: 'get_audit_log',
    description: 'Get the audit log of changes made to a hospital.',
    input_schema: {
      type: 'object',
      properties: { hospital_id: { type: 'string' } },
      required: ['hospital_id'],
    },
  },
  {
    name: 'bulk_update_hospitals',
    description: 'Update the same field(s) across multiple hospitals in one call. If you already have hospital IDs from list_hospitals, pass them in hospital_ids. If you want to update ALL hospitals (or all with a certain status), omit hospital_ids entirely and just pass the fields to change — the system will fetch the relevant IDs automatically. Do NOT pass placeholder strings like "<required>" for hospital_ids.',
    input_schema: {
      type: 'object',
      properties: {
        hospital_ids:     { type: 'array', items: { type: 'string' }, description: 'Specific hospital UUIDs to update. Omit to update all hospitals.' },
        status_filter:    { type: 'string', enum: ['active', 'suspended', 'deempanelled'], description: 'Only update hospitals currently in this status. Omit to update all.' },
        beds_count:       { type: 'number' },
        cashless_enabled: { type: 'boolean' },
        status:           { type: 'string', enum: ['active', 'suspended'] },
      },
      required: [],
    },
  },
  {
    name: 'get_dashboard_stats',
    description: 'Get summary statistics: total hospitals by status and contracts expiring soon.',
    input_schema: { type: 'object', properties: {}, required: [] },
  },
]

const SUGGESTIONS = ['Show dashboard stats', 'List hospitals in Mumbai', 'What plans does Care offer?']

// ── Safe message slice ────────────────────────────────────────────
// Blind .slice(-N) can orphan a 'tool' message if the paired
// 'assistant' (tool_calls) message gets cut from the start.
// Groq rejects that with a 400 validation error.
// This helper trims any leading 'tool' messages after slicing.
function safeSlice(msgs: GroqMsg[], limit: number): GroqMsg[] {
  if (msgs.length <= limit) return msgs
  const sliced = msgs.slice(-limit)
  const safeStart = sliced.findIndex(m => m.role !== 'tool')
  return safeStart > 0 ? sliced.slice(safeStart) : sliced
}

// ── Tool executor ─────────────────────────────────────────────────

async function executeTool(
  name: string,
  input: Record<string, unknown>,
  queryClient: QueryClient,
): Promise<{ result: unknown; isMutation: boolean }> {
  switch (name) {
    case 'list_hospitals': {
      const { data } = await api.get('/hospitals/', { params: { limit: 500, ...input } })
      // Slim to only what the AI needs — full objects bloat the context window
      const slim = (data.items ?? []).map((h: Record<string, unknown>) => ({
        id: h.id, name: h.name, status: h.status,
        city: h.city, state: h.state, cashless_enabled: h.cashless_enabled,
      }))
      return { result: { items: slim, total: data.total }, isMutation: false }
    }
    case 'get_hospital': {
      const { data } = await api.get(`/hospitals/${input.hospital_id}`)
      return { result: data, isMutation: false }
    }
    case 'create_hospital': {
      const { data } = await api.post('/hospitals/', input)
      queryClient.invalidateQueries({ queryKey: ['hospitals'] })
      return { result: data, isMutation: true }
    }
    case 'update_hospital': {
      const { hospital_id, ...rest } = input
      const { data } = await api.patch(`/hospitals/${hospital_id}`, rest)
      queryClient.invalidateQueries({ queryKey: ['hospitals'] })
      queryClient.invalidateQueries({ queryKey: ['hospital', hospital_id] })
      return { result: data, isMutation: true }
    }
    case 'deempanel_hospital': {
      const resp = await api.delete(`/hospitals/${input.hospital_id}`, {
        data: { reason: String(input.reason) },
      })
      queryClient.invalidateQueries({ queryKey: ['hospitals'] })
      queryClient.invalidateQueries({ queryKey: ['hospital', input.hospital_id] })
      return { result: resp.data, isMutation: true }
    }
    case 'list_contracts': {
      const { data } = await api.get(`/hospitals/${input.hospital_id}/contracts`)
      return { result: data, isMutation: false }
    }
    case 'add_contract': {
      const { hospital_id, ...rest } = input
      const { data } = await api.post(`/hospitals/${hospital_id}/contracts`, rest)
      queryClient.invalidateQueries({ queryKey: ['hospital-contracts', hospital_id] })
      return { result: data, isMutation: true }
    }
    case 'update_contract': {
      const { contract_id, ...rest } = input
      const { data } = await api.patch(`/contracts/${contract_id}`, rest)
      // Invalidate all hospital-contracts queries (we don't have hospital_id here)
      queryClient.invalidateQueries({ queryKey: ['hospital-contracts'] })
      return { result: data, isMutation: true }
    }
    case 'list_expiring_contracts': {
      const days = typeof input.days === 'number' ? input.days : 30
      const { data } = await api.get(`/contracts/expiring?days=${days}`)
      return { result: data, isMutation: false }
    }
    case 'list_specialties': {
      const { data } = await api.get(`/hospitals/${input.hospital_id}/specialties`)
      return { result: data, isMutation: false }
    }
    case 'add_specialty': {
      const { data } = await api.post(`/hospitals/${input.hospital_id}/specialties`, {
        name: String(input.name),
      })
      queryClient.invalidateQueries({ queryKey: ['hospital-specialties', input.hospital_id] })
      return { result: data, isMutation: true }
    }
    case 'bulk_update_hospitals': {
      const { hospital_ids: rawIds, status_filter, ...fields } = input

      // If no valid array was provided, fetch IDs automatically
      let ids: string[]
      if (Array.isArray(rawIds) && rawIds.length > 0 && typeof rawIds[0] === 'string') {
        ids = rawIds as string[]
      } else {
        const params: Record<string, unknown> = { limit: 500 }
        if (status_filter) params.status = status_filter
        const listRes = await api.get('/hospitals/', { params })
        ids = (listRes.data.items ?? []).map((h: Record<string, unknown>) => String(h.id))
      }

      const { data } = await api.patch('/hospitals/bulk', { hospital_ids: ids, ...fields })
      queryClient.invalidateQueries({ queryKey: ['hospitals'] })
      return { result: data, isMutation: true }
    }
    case 'get_audit_log': {
      const { data } = await api.get(`/hospitals/${input.hospital_id}/audit-logs`)
      return { result: data, isMutation: false }
    }
    case 'get_dashboard_stats': {
      const [hospitalsRes, expiringRes] = await Promise.all([
        api.get('/hospitals/?limit=500'),
        api.get('/contracts/expiring?days=30'),
      ])
      const h       = (hospitalsRes.data.items ?? hospitalsRes.data) as HospitalItem[]
      const expiring = (expiringRes.data.items  ?? expiringRes.data)  as unknown[]
      return {
        result: {
          total:         h.length,
          active:        h.filter(x => x.status === 'active').length,
          suspended:     h.filter(x => x.status === 'suspended').length,
          deempanelled:  h.filter(x => x.status === 'deempanelled').length,
          expiring_soon: expiring.length,
        },
        isMutation: false,
      }
    }
    default:
      return { result: { error: `Unknown tool: ${name}` }, isMutation: false }
  }
}

// ── Component ─────────────────────────────────────────────────────

export default function ChatBot() {
  const [open,        setOpen]        = useState(false)
  const [displayMsgs, setDisplayMsgs] = useState<DisplayMsg[]>([])
  const [apiMsgs,     setApiMsgs]     = useState<GroqMsg[]>([])
  const [input,       setInput]       = useState('')
  const [isLoading,   setIsLoading]   = useState(false)
  const [pending,     setPending]     = useState<PendingHospital | null>(null)
  const bottomRef   = useRef<HTMLDivElement | null>(null)
  const fileRef     = useRef<HTMLInputElement | null>(null)
  const queryClient = useQueryClient()

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [displayMsgs, isLoading, pending])

  async function sendMessage(text: string) {
    const trimmed = text.trim()
    if (!trimmed || isLoading) return

    setInput('')
    setDisplayMsgs(prev => [...prev, { role: 'user', text: trimmed }])

    let currentMsgs: GroqMsg[] = [...apiMsgs, { role: 'user', content: trimmed }]
    setIsLoading(true)

    try {
      // Agentic loop — keeps calling Groq until it stops requesting tools
      // or we hit MAX_TOOL_ROUNDS (safety cap against runaway loops).
      const MAX_TOOL_ROUNDS = 5
      let isMutation  = false
      let workingShown = false
      let finalText: string | null = null

      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const { data } = await api.post<GroqResponse>('/ai/chat', {
          system:   SYSTEM_PROMPT,
          tools:    TOOLS,
          messages: safeSlice(currentMsgs, 20),
        })

        const choice = data.choices[0]

        if (choice.finish_reason !== 'tool_calls') {
          const content = choice.message.content ?? ''
          // The model occasionally hallucinates <function=...> tags in a plain
          // text response instead of using native tool_calls. Detect this, inject
          // a correction back into the conversation, and retry rather than
          // displaying raw tag markup to the user.
          if (content.includes('<function=') && round < MAX_TOOL_ROUNDS - 1) {
            currentMsgs = [
              ...currentMsgs,
              { role: 'assistant', content },
              {
                role: 'user',
                content:
                  'Your last response contained <function> tags instead of native tool calls. ' +
                  'Please retry using only the native function calling mechanism — ' +
                  'never output tool requests as text.',
              },
            ]
            continue
          }
          // Terminal: genuine text reply
          finalText = content
          currentMsgs = [...currentMsgs, { role: 'assistant', content: finalText }]
          break
        }

        const toolCalls = choice.message.tool_calls
        if (!toolCalls?.length) break

        currentMsgs = [...currentMsgs, choice.message]

        // Show working bubble once, no matter how many tool rounds follow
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
            toolResults.push({
              role:         'tool',
              tool_call_id: toolCall.id,
              content:      JSON.stringify(result),
            })
          } catch (err) {
            // Distinguish a malformed-arguments error from a real tool failure.
            // Feeding a targeted parse-error message back lets the model self-
            // correct on the next round instead of receiving a generic failure.
            const content = err instanceof SyntaxError
              ? `Invalid JSON in tool arguments — please resend with valid JSON. ` +
                `Argument string values must not contain raw newlines. ` +
                `Parse error: ${err.message}`
              : `Error: ${err instanceof Error ? err.message : 'unknown error'}`
            toolResults.push({
              role:         'tool',
              tool_call_id: toolCall.id,
              content,
            })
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
    } catch (err) {
      // Surface the actual Groq error detail when available, not just the HTTP status
      const axiosDetail = (err as { response?: { data?: { detail?: string } } }).response?.data?.detail
      const msg = axiosDetail || (err instanceof Error ? err.message : 'Unknown error')
      setDisplayMsgs(prev => {
        const withoutWorking = prev.filter(m => !m.isWorking)
        return [...withoutWorking, { role: 'assistant', text: `Sorry, something went wrong: ${msg}` }]
      })
    } finally {
      setIsLoading(false)
    }
  }

  // Upload a document → OCR + Groq parse → open the confirmation card.
  // The extracted data deliberately does NOT go into the chat message stream.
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
      const { data } = await api.post<{ extraction: HospitalExtraction }>(
        '/documents/parse', form,
      )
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

  // Whether every required field on the card is filled in.
  function pendingIsComplete(p: PendingHospital): boolean {
    return Boolean(
      p.name.trim() && p.address.trim() && p.city.trim() && p.state.trim() &&
      p.pincode.trim() && p.empanelled_at &&
      Number(p.beds_count) > 0,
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
      setDisplayMsgs(prev => [
        ...prev,
        { role: 'assistant', text: `Empanelled ${name}.`, isDone: true },
      ])
    } catch (err) {
      const axiosDetail = (err as { response?: { data?: { detail?: string } } }).response?.data?.detail
      const msg = axiosDetail || (err instanceof Error ? err.message : 'Unknown error')
      setDisplayMsgs(prev => [
        ...prev,
        { role: 'assistant', text: `Couldn't empanel: ${msg}` },
      ])
    } finally {
      setIsLoading(false)
    }
  }

  const showSuggestions = displayMsgs.length === 0 && !isLoading && !pending

  return (
    <>
      {/* ── Chat panel ── */}
      {open && (
        <div style={{
          position: 'fixed', bottom: 80, right: 24,
          width: 300, height: 420,
          borderRadius: 16,
          boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
          display: 'flex', flexDirection: 'column',
          overflow: 'hidden', zIndex: 1000,
          backgroundColor: '#fff',
        }}>
          {/* Header */}
          <div style={{
            backgroundColor: SIDEBAR_DARK,
            padding: '12px 14px',
            display: 'flex', alignItems: 'center', gap: 10,
            flexShrink: 0,
          }}>
            <span style={{
              backgroundColor: BADGE_YELLOW,
              color: '#0D1B2E',
              fontStyle: 'italic', fontWeight: 800, fontSize: 14,
              borderRadius: 5, padding: '2px 6px', letterSpacing: '-0.3px',
            }}>
              care
            </span>
            <span style={{ color: '#fff', fontWeight: 600, fontSize: 13, flex: 1 }}>
              Assistant
            </span>
            <button
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              style={{
                background: 'none', border: 'none',
                color: 'rgba(255,255,255,0.8)',
                cursor: 'pointer', fontSize: 20, lineHeight: 1, padding: '2px 4px',
              }}
            >
              ×
            </button>
          </div>

          {/* Messages */}
          <div style={{
            flex: 1, overflowY: 'auto',
            backgroundColor: '#F0F4FB',
            padding: '12px 10px 6px',
            display: 'flex', flexDirection: 'column', gap: 8,
          }}>
            {showSuggestions && (
              <div style={{
                display: 'flex', flexDirection: 'column',
                alignItems: 'center', gap: 8, paddingTop: 8,
              }}>
                <p style={{ margin: 0, fontSize: 12, color: '#5A6E8A', textAlign: 'center' }}>
                  Ask about your hospital network
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
                  {SUGGESTIONS.map(s => (
                    <button
                      key={s}
                      onClick={() => sendMessage(s)}
                      style={{
                        backgroundColor: '#EEF4FB', color: BRAND_BLUE,
                        border: `1px solid ${CARE_BORDER}`,
                        borderRadius: 20, padding: '5px 12px',
                        fontSize: 12, cursor: 'pointer', fontWeight: 500,
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {displayMsgs.map((msg, i) => (
              <div
                key={i}
                style={{
                  display: 'flex', flexDirection: 'column',
                  alignItems: msg.role === 'user' ? 'flex-end' : 'flex-start',
                }}
              >
                <div style={{
                  maxWidth: msg.role === 'user' ? '80%' : '85%',
                  padding: '8px 12px',
                  borderRadius: msg.role === 'user'
                    ? '14px 4px 14px 14px'
                    : '4px 14px 14px 14px',
                  backgroundColor: msg.role === 'user' ? BRAND_BLUE : '#fff',
                  color: msg.role === 'user' ? '#fff' : '#0D1B2E',
                  border: msg.role === 'assistant' ? `1px solid ${CARE_BORDER}` : 'none',
                  fontSize: 13, lineHeight: 1.5, wordBreak: 'break-word',
                  fontStyle: msg.isWorking ? 'italic' : 'normal',
                  opacity: msg.isWorking ? 0.65 : 1,
                }}>
                  {msg.text}
                  {msg.isDone && (
                    <div style={{
                      display: 'inline-block',
                      backgroundColor: '#DCFCE7', color: '#15803D',
                      fontSize: 11, borderRadius: 10,
                      padding: '1px 7px', marginTop: 4, marginLeft: 6,
                    }}>
                      ✓ Done
                    </div>
                  )}
                </div>
              </div>
            ))}

            {/* Confirmation card — review/edit OCR'd fields before empanelling */}
            {pending && (
              <div style={{
                backgroundColor: '#fff',
                border: `1px solid ${CARE_BORDER}`,
                borderRadius: 12,
                padding: 12,
                display: 'flex', flexDirection: 'column', gap: 8,
                boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
              }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: BRAND_BLUE }}>
                  Ready to empanel{pending.name.trim() ? ` ${pending.name.trim()}` : ' this hospital'}
                  {Number(pending.beds_count) > 0 ? ` with ${pending.beds_count} beds?` : '?'}
                </div>
                <div style={{ fontSize: 11, color: '#5A6E8A', marginTop: -4 }}>
                  Review the details below — fill in anything missing.
                </div>

                {CARD_TEXT_FIELDS.map(({ key, label }) => (
                  <label key={key} style={cardLabelStyle}>
                    {label}
                    <input
                      type="text"
                      value={pending[key] as string}
                      onChange={e => setPending(p => p ? { ...p, [key]: e.target.value } : p)}
                      style={cardInputStyle}
                    />
                  </label>
                ))}

                <div style={{ display: 'flex', gap: 8 }}>
                  <label style={{ ...cardLabelStyle, flex: 1 }}>
                    Beds
                    <input
                      type="number"
                      min={1}
                      value={pending.beds_count}
                      onChange={e => setPending(p => p ? { ...p, beds_count: e.target.value } : p)}
                      style={cardInputStyle}
                    />
                  </label>
                  <label style={{ ...cardLabelStyle, flex: 1 }}>
                    Empanelled on
                    <input
                      type="date"
                      value={pending.empanelled_at}
                      onChange={e => setPending(p => p ? { ...p, empanelled_at: e.target.value } : p)}
                      style={cardInputStyle}
                    />
                  </label>
                </div>

                <label style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  fontSize: 12, color: '#0D1B2E', cursor: 'pointer',
                }}>
                  <input
                    type="checkbox"
                    checked={pending.cashless_enabled}
                    onChange={e => setPending(p => p ? { ...p, cashless_enabled: e.target.checked } : p)}
                  />
                  Cashless enabled
                </label>

                <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                  <button
                    onClick={confirmEmpanel}
                    disabled={isLoading || !pendingIsComplete(pending)}
                    style={{
                      flex: 1,
                      backgroundColor: isLoading || !pendingIsComplete(pending) ? '#C8D9EF' : BRAND_BLUE,
                      color: '#fff', border: 'none', borderRadius: 8,
                      padding: '7px 0', fontSize: 12, fontWeight: 600,
                      cursor: isLoading || !pendingIsComplete(pending) ? 'default' : 'pointer',
                    }}
                  >
                    Confirm
                  </button>
                  <button
                    onClick={() => setPending(null)}
                    disabled={isLoading}
                    style={{
                      flex: 1,
                      backgroundColor: '#fff', color: '#5A6E8A',
                      border: `1px solid ${CARE_BORDER}`, borderRadius: 8,
                      padding: '7px 0', fontSize: 12, fontWeight: 600,
                      cursor: isLoading ? 'default' : 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Bouncing dots — while loading, before working bubble appears */}
            {isLoading && !displayMsgs.some(m => m.isWorking) && (
              <div style={{ display: 'flex', alignItems: 'flex-start' }}>
                <div style={{
                  backgroundColor: '#fff',
                  border: `1px solid ${CARE_BORDER}`,
                  borderRadius: '4px 14px 14px 14px',
                  padding: '10px 14px',
                  display: 'flex', gap: 4, alignItems: 'center',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                }}>
                  {[0, 1, 2].map(j => (
                    <span key={j} style={{
                      width: 7, height: 7, borderRadius: '50%',
                      backgroundColor: BRAND_BLUE,
                      display: 'inline-block',
                      animation: 'chatbot-bounce 1.2s ease-in-out infinite',
                      animationDelay: `${j * 0.2}s`,
                      opacity: 0.6,
                    }} />
                  ))}
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Input bar */}
          <div style={{
            padding: '8px 10px',
            borderTop: `1px solid ${CARE_BORDER}`,
            backgroundColor: '#fff',
            display: 'flex', gap: 6, alignItems: 'center',
            flexShrink: 0,
          }}>
            <input
              ref={fileRef}
              type="file"
              accept={ACCEPTED_FILES}
              style={{ display: 'none' }}
              onChange={e => {
                const f = e.target.files?.[0]
                if (f) handleFile(f)
                e.target.value = ''  // allow re-uploading the same file
              }}
            />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={isLoading}
              aria-label="Upload document"
              title="Upload a PDF or image to empanel a hospital"
              style={{
                background: 'none', border: 'none',
                color: isLoading ? '#C8D9EF' : BRAND_BLUE,
                cursor: isLoading ? 'default' : 'pointer',
                fontSize: 18, lineHeight: 1, padding: '4px 2px',
                flexShrink: 0,
              }}
            >
              📎
            </button>
            <input
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) sendMessage(input) }}
              placeholder="Type a question…"
              disabled={isLoading}
              style={{
                flex: 1, padding: '7px 10px',
                borderRadius: 20,
                border: `1px solid ${CARE_BORDER}`,
                fontSize: 13, outline: 'none', color: '#0D1B2E',
                background: isLoading ? '#F0F4FB' : '#fff',
              }}
            />
            <button
              onClick={() => sendMessage(input)}
              disabled={isLoading || !input.trim()}
              style={{
                backgroundColor: isLoading || !input.trim() ? '#C8D9EF' : BRAND_BLUE,
                color: '#fff', border: 'none',
                borderRadius: 8, padding: '6px 14px',
                fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap',
                cursor: isLoading || !input.trim() ? 'default' : 'pointer',
              }}
            >
              Send
            </button>
          </div>
        </div>
      )}

      {/* ── FAB ── */}
      <button
        onClick={() => setOpen(o => !o)}
        aria-label={open ? 'Close chat' : 'Open chat'}
        style={{
          position: 'fixed', bottom: 24, right: 24,
          width: 52, height: 52, borderRadius: '50%',
          backgroundColor: BRAND_BLUE, border: 'none',
          cursor: 'pointer', fontSize: 24,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1001,
          boxShadow: '0 4px 16px rgba(26,95,173,0.45)',
          transition: 'transform 0.15s',
        }}
        onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.08)' }}
        onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)' }}
      >
        🤖
        {!open && (
          <span style={{
            position: 'absolute', top: 4, right: 4,
            width: 10, height: 10, borderRadius: '50%',
            backgroundColor: BADGE_YELLOW, border: '2px solid #fff',
          }} />
        )}
      </button>

      <style>{`
        @keyframes chatbot-bounce {
          0%, 60%, 100% { transform: translateY(0); }
          30%            { transform: translateY(-5px); }
        }
      `}</style>
    </>
  )
}
