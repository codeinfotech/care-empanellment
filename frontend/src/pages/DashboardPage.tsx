import { useQuery } from '@tanstack/react-query'
import api from '../api/client'

// ── Types ──────────────────────────────────────────────────────────

interface Hospital {
  id: string
  name: string
  city: string
  state: string
  status: 'active' | 'suspended' | 'deempanelled'
  beds_count: number
  empanelled_at: string
}

interface HospitalsResponse {
  items: Hospital[]
  total: number
}

interface Contract {
  id: string
  hospital_id: string
  tpa_name: string
  expiry_date: string
  status: string
}

// ── Stat card config ──────────────────────────────────────────────

interface StatCard {
  label: string
  value: number | null
  topColor: string
  icon: string
  description: string
}

// ── Skeleton helpers ──────────────────────────────────────────────

function SkeletonBox({ w = '100%', h = 16 }: { w?: string | number; h?: number }) {
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: 6,
        background: 'linear-gradient(90deg, #e8eef5 25%, #d4dde8 50%, #e8eef5 75%)',
        backgroundSize: '400% 100%',
        animation: 'skeleton-shimmer 1.4s ease infinite',
      }}
    />
  )
}

function StatCardSkeleton() {
  return (
    <div
      style={{
        backgroundColor: '#fff',
        border: '1px solid #C8D9EF',
        borderRadius: 10,
        borderTop: '4px solid #e8eef5',
        padding: '18px 20px',
      }}
    >
      <SkeletonBox w={80} h={11} />
      <div style={{ marginTop: 12 }}><SkeletonBox w={60} h={28} /></div>
      <div style={{ marginTop: 8 }}><SkeletonBox w={100} h={11} /></div>
    </div>
  )
}

// ── Row skeleton ──────────────────────────────────────────────────

function TableRowSkeleton() {
  return (
    <tr>
      {[120, 90, 80, 110].map((w, i) => (
        <td key={i} style={{ padding: '12px 16px' }}>
          <SkeletonBox w={w} h={12} />
        </td>
      ))}
    </tr>
  )
}

// ── Main component ────────────────────────────────────────────────

export default function DashboardPage() {
  const { data: hospitalsData, isLoading: loadingHospitals } = useQuery({
    queryKey: ['hospitals', 'all'],
    queryFn: async () => {
      const res = await api.get<HospitalsResponse>('/hospitals/?limit=200')
      return res.data
    },
  })

  const { data: expiringContracts, isLoading: loadingContracts } = useQuery({
    queryKey: ['contracts', 'expiring', 30],
    queryFn: async () => {
      const res = await api.get<Contract[]>('/contracts/expiring?days=30')
      return res.data
    },
  })

  const hospitals = hospitalsData?.items ?? []
  const total     = hospitalsData?.total ?? null
  const active    = hospitals.filter(h => h.status === 'active').length
  const suspended = hospitals.filter(h => h.status === 'suspended').length
  const expiring  = expiringContracts?.length ?? null

  const loading = loadingHospitals || loadingContracts

  const cards: StatCard[] = [
    {
      label:       'Total Hospitals',
      value:       total,
      topColor:    '#1A5FAD',
      icon:        '🏥',
      description: 'Registered in network',
    },
    {
      label:       'Active',
      value:       loadingHospitals ? null : active,
      topColor:    '#16A34A',
      icon:        '✓',
      description: 'Currently empanelled',
    },
    {
      label:       'Suspended',
      value:       loadingHospitals ? null : suspended,
      topColor:    '#F47920',
      icon:        '⚠',
      description: 'Pending review',
    },
    {
      label:       'Contracts Expiring',
      value:       expiring,
      topColor:    '#DC2626',
      icon:        '⏰',
      description: 'Within 30 days',
    },
  ]

  // Recent activity: use hospitals sorted by empanelled_at descending
  const recentHospitals = [...hospitals]
    .sort((a, b) => new Date(b.empanelled_at).getTime() - new Date(a.empanelled_at).getTime())
    .slice(0, 8)

  return (
    <>
      {/* Shimmer keyframe */}
      <style>{`
        @keyframes skeleton-shimmer {
          0%   { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
      `}</style>

      <div style={{ maxWidth: 900 }}>
        {/* Page header */}
        <div style={{ marginBottom: 24 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0D1B2E' }}>
            Dashboard
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#5A6E8A' }}>
            Hospital network at a glance
          </p>
        </div>

        {/* Stat cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 16,
            marginBottom: 28,
          }}
        >
          {loading
            ? Array.from({ length: 4 }).map((_, i) => <StatCardSkeleton key={i} />)
            : cards.map(card => (
                <div
                  key={card.label}
                  style={{
                    backgroundColor: '#fff',
                    border: '1px solid #C8D9EF',
                    borderRadius: 10,
                    borderTop: `4px solid ${card.topColor}`,
                    padding: '18px 20px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      marginBottom: 10,
                    }}
                  >
                    <p
                      style={{
                        margin: 0,
                        fontSize: 11,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        color: '#5A6E8A',
                      }}
                    >
                      {card.label}
                    </p>
                    <span style={{ fontSize: 16 }}>{card.icon}</span>
                  </div>

                  <p
                    style={{
                      margin: 0,
                      fontSize: 32,
                      fontWeight: 800,
                      color: '#0D1B2E',
                      lineHeight: 1,
                    }}
                  >
                    {card.value ?? '—'}
                  </p>

                  <p style={{ margin: '6px 0 0', fontSize: 11, color: '#5A6E8A' }}>
                    {card.description}
                  </p>
                </div>
              ))}
        </div>

        {/* Recent activity table */}
        <div
          style={{
            backgroundColor: '#fff',
            border: '1px solid #C8D9EF',
            borderRadius: 10,
            overflow: 'hidden',
          }}
        >
          {/* Table header */}
          <div
            style={{
              padding: '14px 20px',
              borderBottom: '1px solid #C8D9EF',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#0D1B2E' }}>
              Recent Activity
            </h3>
            <span
              style={{
                fontSize: 11,
                backgroundColor: '#EEF4FB',
                color: '#1A5FAD',
                padding: '2px 8px',
                borderRadius: 20,
                fontWeight: 600,
              }}
            >
              Empanelments
            </span>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ backgroundColor: '#F8FAFD' }}>
                {['Hospital', 'Location', 'Status', 'Empanelled on'].map(h => (
                  <th
                    key={h}
                    style={{
                      padding: '10px 16px',
                      textAlign: 'left',
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.07em',
                      color: '#5A6E8A',
                      borderBottom: '1px solid #C8D9EF',
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? Array.from({ length: 5 }).map((_, i) => <TableRowSkeleton key={i} />)
                : recentHospitals.length === 0
                  ? (
                    <tr>
                      <td
                        colSpan={4}
                        style={{ padding: '32px 16px', textAlign: 'center', color: '#5A6E8A', fontSize: 13 }}
                      >
                        No hospital data found.
                      </td>
                    </tr>
                  )
                  : recentHospitals.map((h, i) => (
                    <tr
                      key={h.id}
                      style={{
                        borderBottom: i < recentHospitals.length - 1 ? '1px solid #EEF4FB' : 'none',
                      }}
                    >
                      {/* Hospital name */}
                      <td style={{ padding: '12px 16px', color: '#0D1B2E', fontWeight: 500 }}>
                        {h.name}
                      </td>

                      {/* Location */}
                      <td style={{ padding: '12px 16px', color: '#5A6E8A' }}>
                        {h.city}, {h.state}
                      </td>

                      {/* Status badge */}
                      <td style={{ padding: '12px 16px' }}>
                        <StatusBadge status={h.status} />
                      </td>

                      {/* Date */}
                      <td style={{ padding: '12px 16px', color: '#5A6E8A' }}>
                        {formatDate(h.empanelled_at)}
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

// ── Helpers ───────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { bg: string; color: string }> = {
    active:       { bg: '#DCFCE7', color: '#15803D' },
    suspended:    { bg: '#FEF3C7', color: '#B45309' },
    deempanelled: { bg: '#FEE2E2', color: '#B91C1C' },
  }
  const style = map[status] ?? { bg: '#F1F5F9', color: '#475569' }
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 9px',
        borderRadius: 20,
        fontSize: 11,
        fontWeight: 600,
        textTransform: 'capitalize',
        backgroundColor: style.bg,
        color: style.color,
      }}
    >
      {status}
    </span>
  )
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return iso
  }
}
