import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import api from '../api/client'

// ── Types ────────────────────────────────────────────────────────

interface Contract {
  id: string
  hospital_id: string
  tpa_name: string
  start_date: string
  expiry_date: string
  status: 'active' | 'expired' | 'terminated'
  created_at: string
}

interface Hospital {
  id: string
  name: string
  city: string
  state: string
}

interface HospitalsResponse {
  items: Hospital[]
  total: number
}

const DAY_OPTIONS = [30, 60, 90]

// ── Helpers ──────────────────────────────────────────────────────

function fmt(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return iso
  }
}

function daysUntil(iso: string): number {
  const diff = new Date(iso).getTime() - Date.now()
  return Math.ceil(diff / (1000 * 60 * 60 * 24))
}

// ── Page ─────────────────────────────────────────────────────────

export default function ContractsPage() {
  const navigate = useNavigate()
  const [days, setDays] = useState(30)

  const { data: contracts, isLoading: loadingContracts, isError } = useQuery({
    queryKey: ['contracts', 'expiring', days],
    queryFn: async () => {
      const res = await api.get<Contract[]>(`/contracts/expiring?days=${days}`)
      return res.data
    },
  })

  // Hospitals are fetched separately to resolve hospital_id → name,
  // since /contracts/expiring only returns hospital_id.
  const { data: hospitalsData } = useQuery({
    queryKey: ['hospitals'],
    queryFn: async () => {
      const res = await api.get<HospitalsResponse>('/hospitals/?limit=500')
      return res.data
    },
  })

  const hospitalMap = new Map<string, Hospital>()
  for (const h of hospitalsData?.items ?? []) hospitalMap.set(h.id, h)

  const rows = contracts ?? []

  return (
    <div style={{ maxWidth: 1000 }}>
      {/* Page header */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 20, gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0D1B2E' }}>Expiring Contracts</h2>
          <p style={{ margin: '3px 0 0', fontSize: 13, color: '#5A6E8A' }}>
            Active TPA contracts expiring within {days} days
          </p>
        </div>

        {/* Window selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12, color: '#5A6E8A', fontWeight: 500 }}>Window</span>
          <select
            value={days}
            onChange={e => setDays(Number(e.target.value))}
            style={{
              padding: '7px 28px 7px 11px',
              border: '1.5px solid #C8D9EF',
              borderRadius: 7,
              fontSize: 13,
              color: '#0D1B2E',
              backgroundColor: '#fff',
              cursor: 'pointer',
              appearance: 'auto',
              outline: 'none',
            }}
          >
            {DAY_OPTIONS.map(d => (
              <option key={d} value={d}>Next {d} days</option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div style={{ backgroundColor: '#fff', border: '1px solid #C8D9EF', borderRadius: 10, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ backgroundColor: '#F8FAFD' }}>
              {['Hospital', 'TPA Name', 'Expiry Date', 'Days Left', 'Status'].map(h => (
                <th
                  key={h}
                  style={{
                    padding: '11px 16px',
                    textAlign: 'left',
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: '#5A6E8A',
                    borderBottom: '1px solid #C8D9EF',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loadingContracts && (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} style={{ borderBottom: '1px solid #EEF4FB' }}>
                  {[180, 140, 90, 60, 70].map((w, j) => (
                    <td key={j} style={{ padding: '13px 16px' }}>
                      <div style={{ height: 12, width: w, borderRadius: 6, backgroundColor: '#E8EEF5' }} />
                    </td>
                  ))}
                </tr>
              ))
            )}

            {isError && (
              <tr>
                <td colSpan={5} style={{ padding: '32px 16px', textAlign: 'center', color: '#B91C1C' }}>
                  Failed to load contracts.
                </td>
              </tr>
            )}

            {!loadingContracts && !isError && rows.length === 0 && (
              <tr>
                <td colSpan={5} style={{ padding: '40px 16px', textAlign: 'center', color: '#5A6E8A' }}>
                  No contracts expiring within {days} days.
                </td>
              </tr>
            )}

            {!loadingContracts && !isError && rows.map((c, i) => {
              const hospital = hospitalMap.get(c.hospital_id)
              const left = daysUntil(c.expiry_date)
              return (
                <tr
                  key={c.id}
                  style={{
                    borderBottom: i < rows.length - 1 ? '1px solid #EEF4FB' : 'none',
                    transition: 'background 0.1s',
                  }}
                  onMouseEnter={e => { (e.currentTarget as HTMLTableRowElement).style.backgroundColor = '#F8FAFD' }}
                  onMouseLeave={e => { (e.currentTarget as HTMLTableRowElement).style.backgroundColor = '' }}
                >
                  {/* Hospital name → link to detail */}
                  <td style={{ padding: '12px 16px' }}>
                    <button
                      onClick={() => navigate(`/hospitals/${c.hospital_id}`)}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        fontWeight: 600,
                        fontSize: 13,
                        color: '#1A5FAD',
                        textAlign: 'left',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.textDecoration = 'underline' }}
                      onMouseLeave={e => { e.currentTarget.style.textDecoration = 'none' }}
                    >
                      {hospital?.name ?? 'Unknown hospital'}
                    </button>
                    {hospital && (
                      <div style={{ fontSize: 11, color: '#5A6E8A', marginTop: 2 }}>
                        {hospital.city}, {hospital.state}
                      </div>
                    )}
                  </td>

                  {/* TPA */}
                  <td style={{ padding: '12px 16px', color: '#0D1B2E', fontWeight: 500 }}>
                    {c.tpa_name}
                  </td>

                  {/* Expiry date */}
                  <td style={{ padding: '12px 16px', color: '#5A6E8A', whiteSpace: 'nowrap' }}>
                    {fmt(c.expiry_date)}
                  </td>

                  {/* Days left */}
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: left <= 7 ? '#B91C1C' : left <= 30 ? '#B45309' : '#5A6E8A',
                    }}>
                      {left < 0 ? 'Expired' : `${left}d`}
                    </span>
                  </td>

                  {/* Status */}
                  <td style={{ padding: '12px 16px' }}>
                    <ContractStatusBadge status={c.status} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Status badge ─────────────────────────────────────────────────

function ContractStatusBadge({ status }: { status: string }) {
  const map: Record<string, { bg: string; color: string }> = {
    active:     { bg: '#DCFCE7', color: '#15803D' },
    expired:    { bg: '#FEE2E2', color: '#B91C1C' },
    terminated: { bg: '#FEF3C7', color: '#B45309' },
  }
  const s = map[status] ?? { bg: '#F1F5F9', color: '#475569' }
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '3px 10px',
        borderRadius: 20,
        fontSize: 11,
        fontWeight: 600,
        textTransform: 'capitalize',
        backgroundColor: s.bg,
        color: s.color,
      }}
    >
      {status}
    </span>
  )
}
