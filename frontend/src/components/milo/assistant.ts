// ── Milo's "brain": the assistant backend layer ───────────────────
// This module is the single seam between Milo's UI and the server. Today it
// talks to the Groq-backed /ai/chat agentic endpoint and the /documents/parse
// OCR endpoint. To repoint Milo at a different assistant later, change only
// this file — MiloChatBot.tsx imports everything it needs from here.

import type { QueryClient } from '@tanstack/react-query'
import api from '../../api/client'

// ── Groq / OpenAI message types ───────────────────────────────────

export interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export type GroqMsg =
  | { role: 'user';      content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool';      tool_call_id: string; content: string }

export interface GroqChoice {
  finish_reason: string
  message: { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
}

export interface GroqResponse { choices: GroqChoice[] }

interface HospitalItem { status: string }

// ── Document parse / confirmation card ────────────────────────────

export interface HospitalExtraction {
  name?:             string | null
  address?:          string | null
  city?:             string | null
  state?:            string | null
  pincode?:          string | null
  beds_count?:       number | null
  cashless_enabled?: boolean | null
  empanelled_at?:    string | null
}

export const ACCEPTED_FILES = '.pdf,.jpg,.jpeg,.png'

export const SUGGESTIONS = [
  'Show dashboard stats',
  'List hospitals in Mumbai',
  'What plans does Care offer?',
]

// ── Tools (Anthropic format — backend converts to OpenAI) ─────────

export const TOOLS: Array<{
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

// ── Safe message slice ────────────────────────────────────────────
// Blind .slice(-N) can orphan a 'tool' message if the paired
// 'assistant' (tool_calls) message gets cut from the start.
// Groq rejects that with a 400 validation error.
// This helper trims any leading 'tool' messages after slicing.
export function safeSlice(msgs: GroqMsg[], limit: number): GroqMsg[] {
  if (msgs.length <= limit) return msgs
  const sliced = msgs.slice(-limit)
  const safeStart = sliced.findIndex(m => m.role !== 'tool')
  return safeStart > 0 ? sliced.slice(safeStart) : sliced
}

// ── Tool executor ─────────────────────────────────────────────────

export async function executeTool(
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
      const h        = (hospitalsRes.data.items ?? hospitalsRes.data) as HospitalItem[]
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
