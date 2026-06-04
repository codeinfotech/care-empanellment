import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../api/client'

// ── Types ─────────────────────────────────────────────────────────

type TabId = 'details' | 'contracts' | 'specialties' | 'audit'

interface Hospital {
  id: string; name: string; address: string; city: string; state: string
  pincode: string; beds_count: number; cashless_enabled: boolean
  status: 'active' | 'suspended' | 'deempanelled'
  empanelled_at: string; created_at: string; updated_at: string
}

interface Contract {
  id: string; hospital_id: string; tpa_name: string
  start_date: string; expiry_date: string
  status: 'active' | 'expired' | 'terminated'; created_at: string
}

interface Specialty { id: string; name: string; created_at: string }

interface AuditEntry {
  id: string; hospital_id: string | null; action: string
  changed_by: string; note: string | null; created_at: string
}

interface HospForm {
  name: string; address: string; city: string; state: string
  pincode: string; beds_count: string; cashless_enabled: boolean; empanelled_at: string
}

const EMPTY_HOSP: HospForm = {
  name: '', address: '', city: '', state: '',
  pincode: '', beds_count: '', cashless_enabled: false, empanelled_at: '',
}

// ── Shared styles ─────────────────────────────────────────────────

const S = {
  input: {
    width: '100%', boxSizing: 'border-box' as const,
    padding: '8px 11px', border: '1.5px solid #C8D9EF',
    borderRadius: 7, fontSize: 13, color: '#0D1B2E', outline: 'none',
    backgroundColor: '#fff', transition: 'border-color 0.15s',
  },
  label: {
    display: 'block', fontSize: 10, fontWeight: 700,
    letterSpacing: '0.07em', textTransform: 'uppercase' as const,
    color: '#5A6E8A', marginBottom: 5,
  },
  overlay: {
    position: 'fixed' as const, inset: 0,
    backgroundColor: 'rgba(13,30,46,0.55)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 1500, padding: 16,
  },
  panel: (accentColor = '#1A5FAD') => ({
    backgroundColor: '#fff', borderRadius: 12, width: '100%',
    maxWidth: 460, maxHeight: '92vh', overflowY: 'auto' as const,
    boxShadow: '0 16px 48px rgba(0,0,0,0.24)',
    borderTop: `4px solid ${accentColor}`,
  }),
  modalHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '16px 20px 13px', borderBottom: '1px solid #C8D9EF',
  },
  btnPrimary: (disabled = false) => ({
    padding: '8px 20px', borderRadius: 7, border: 'none',
    backgroundColor: disabled ? '#6B8FC4' : '#1A5FAD',
    color: '#fff', fontSize: 13, fontWeight: 600,
    cursor: disabled ? 'not-allowed' : 'pointer',
  }),
  btnCancel: {
    padding: '8px 18px', borderRadius: 7,
    border: '1.5px solid #C8D9EF', backgroundColor: '#fff',
    color: '#5A6E8A', fontSize: 13, fontWeight: 600, cursor: 'pointer',
  },
}

// ── Helpers ───────────────────────────────────────────────────────

function fmt(iso: string) {
  try { return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) }
  catch { return iso }
}

function fmtTs(iso: string) {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    })
  } catch { return iso }
}

// ── Toast ─────────────────────────────────────────────────────────

function Toast({ text, ok }: { text: string; ok: boolean }) {
  return (
    <div style={{
      position: 'fixed', bottom: 88, left: '50%',
      transform: 'translateX(-50%)', zIndex: 2000,
      backgroundColor: ok ? '#15803D' : '#B91C1C',
      color: '#fff', padding: '10px 20px', borderRadius: 8,
      fontSize: 13, fontWeight: 500, boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
      whiteSpace: 'nowrap', pointerEvents: 'none',
      animation: 'toast-in 0.18s ease',
    }}>
      {text}
    </div>
  )
}

// ── Overlay wrapper ───────────────────────────────────────────────

function Overlay({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div ref={ref} style={S.overlay} onClick={e => { if (e.target === ref.current) onClose() }}>
      {children}
    </div>
  )
}

function CloseBtn({ onClose }: { onClose: () => void }) {
  return (
    <button onClick={onClose} style={{
      background: 'none', border: 'none', fontSize: 20,
      cursor: 'pointer', color: '#5A6E8A', lineHeight: 1, padding: 2,
    }}>✕</button>
  )
}

// ── Edit Hospital Modal ───────────────────────────────────────────

function EditHospitalModal({
  form, saving, onChange, onSubmit, onClose,
}: {
  form: HospForm; saving: boolean
  onChange: (p: Partial<HospForm>) => void
  onSubmit: (e: FormEvent) => void; onClose: () => void
}) {
  const FIELDS: Array<{ key: keyof HospForm; label: string; type?: string; placeholder?: string; maxLen?: number }> = [
    { key: 'name',          label: 'Hospital Name',   placeholder: 'Apollo Hospital' },
    { key: 'address',       label: 'Address',          placeholder: 'Street address' },
    { key: 'city',          label: 'City',             placeholder: 'Mumbai' },
    { key: 'state',         label: 'State',            placeholder: 'Maharashtra' },
    { key: 'pincode',       label: 'Pincode',          placeholder: '400001', maxLen: 6 },
    { key: 'beds_count',    label: 'Number of Beds',   placeholder: '200', type: 'number' },
    { key: 'empanelled_at', label: 'Empanelment Date', type: 'date' },
  ]

  return (
    <Overlay onClose={onClose}>
      <div style={S.panel()}>
        <div style={S.modalHeader}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0D1B2E' }}>Edit Hospital</h2>
          <CloseBtn onClose={onClose} />
        </div>
        <form onSubmit={onSubmit} style={{ padding: '18px 20px 20px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 14px' }}>
            {FIELDS.map(f => (
              <div key={f.key} style={{ gridColumn: (f.key === 'name' || f.key === 'address') ? 'span 2' : 'span 1' }}>
                <label style={S.label}>{f.label}</label>
                <input
                  type={f.type ?? 'text'} required
                  maxLength={f.maxLen} placeholder={f.placeholder}
                  value={form[f.key] as string}
                  onChange={e => onChange({ [f.key]: e.target.value })}
                  style={S.input}
                  onFocus={e => { e.currentTarget.style.borderColor = '#1A5FAD' }}
                  onBlur={e  => { e.currentTarget.style.borderColor = '#C8D9EF' }}
                />
              </div>
            ))}
            {/* Cashless toggle */}
            <div style={{ gridColumn: 'span 2', display: 'flex', alignItems: 'center', gap: 10, paddingTop: 2 }}>
              <label style={{ ...S.label, marginBottom: 0 }}>Cashless Enabled</label>
              <button type="button" role="switch" aria-checked={form.cashless_enabled}
                onClick={() => onChange({ cashless_enabled: !form.cashless_enabled })}
                style={{
                  width: 44, height: 24, borderRadius: 12, border: 'none',
                  cursor: 'pointer', flexShrink: 0, position: 'relative',
                  backgroundColor: form.cashless_enabled ? '#1A5FAD' : '#C8D9EF',
                  transition: 'background 0.2s',
                }}
              >
                <span style={{
                  position: 'absolute', top: 3, width: 18, height: 18, borderRadius: '50%',
                  backgroundColor: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                  left: form.cashless_enabled ? 23 : 3, transition: 'left 0.2s',
                }} />
              </button>
              <span style={{ fontSize: 13, color: form.cashless_enabled ? '#1A5FAD' : '#5A6E8A', fontWeight: 500 }}>
                {form.cashless_enabled ? 'Yes' : 'No'}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
            <button type="button" onClick={onClose} style={S.btnCancel}>Cancel</button>
            <button type="submit" disabled={saving} style={S.btnPrimary(saving)}>
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </Overlay>
  )
}

// ── Deempanel Dialog ──────────────────────────────────────────────

function DeempanelDialog({
  hospitalName, reason, saving,
  onReasonChange, onConfirm, onClose,
}: {
  hospitalName: string; reason: string; saving: boolean
  onReasonChange: (v: string) => void; onConfirm: () => void; onClose: () => void
}) {
  return (
    <Overlay onClose={onClose}>
      <div style={{ ...S.panel('#DC2626'), maxWidth: 400, padding: '20px 22px' }}>
        <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
          <div style={{
            width: 38, height: 38, borderRadius: '50%', backgroundColor: '#FEE2E2',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0,
          }}>⚠</div>
          <div>
            <h3 style={{ margin: '0 0 3px', fontSize: 14, fontWeight: 700, color: '#0D1B2E' }}>
              Deempanel Hospital?
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: '#5A6E8A' }}>
              <strong style={{ color: '#0D1B2E' }}>{hospitalName}</strong> will be marked as deempanelled.
            </p>
          </div>
        </div>
        <div style={{ marginBottom: 18 }}>
          <label style={S.label}>Reason (required)</label>
          <textarea required value={reason} onChange={e => onReasonChange(e.target.value)}
            placeholder="e.g. Failed audit, non-compliant…" rows={3}
            style={{ ...S.input, resize: 'vertical', minHeight: 68, fontFamily: 'inherit' }}
            onFocus={e => { e.currentTarget.style.borderColor = '#DC2626' }}
            onBlur={e  => { e.currentTarget.style.borderColor = '#C8D9EF' }}
          />
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={S.btnCancel}>Cancel</button>
          <button onClick={onConfirm} disabled={saving || !reason.trim()}
            style={{
              ...S.btnPrimary(saving || !reason.trim()),
              backgroundColor: saving || !reason.trim() ? '#F5A3A3' : '#DC2626',
            }}>
            {saving ? 'Processing…' : 'Confirm'}
          </button>
        </div>
      </div>
    </Overlay>
  )
}

// ── Add Contract Modal ────────────────────────────────────────────

function AddContractModal({
  form, saving, onChange, onSubmit, onClose,
}: {
  form: { tpa_name: string; start_date: string; expiry_date: string }; saving: boolean
  onChange: (p: Partial<typeof form>) => void
  onSubmit: (e: FormEvent) => void; onClose: () => void
}) {
  return (
    <Overlay onClose={onClose}>
      <div style={S.panel()}>
        <div style={S.modalHeader}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0D1B2E' }}>Add Contract</h2>
          <CloseBtn onClose={onClose} />
        </div>
        <form onSubmit={onSubmit} style={{ padding: '18px 20px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={S.label}>TPA Name</label>
            <input type="text" required placeholder="e.g. Star Health TPA"
              value={form.tpa_name} onChange={e => onChange({ tpa_name: e.target.value })}
              style={S.input}
              onFocus={e => { e.currentTarget.style.borderColor = '#1A5FAD' }}
              onBlur={e  => { e.currentTarget.style.borderColor = '#C8D9EF' }}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={S.label}>Start Date</label>
              <input type="date" required value={form.start_date}
                onChange={e => onChange({ start_date: e.target.value })}
                style={S.input}
                onFocus={e => { e.currentTarget.style.borderColor = '#1A5FAD' }}
                onBlur={e  => { e.currentTarget.style.borderColor = '#C8D9EF' }}
              />
            </div>
            <div>
              <label style={S.label}>Expiry Date</label>
              <input type="date" required value={form.expiry_date}
                onChange={e => onChange({ expiry_date: e.target.value })}
                style={S.input}
                onFocus={e => { e.currentTarget.style.borderColor = '#1A5FAD' }}
                onBlur={e  => { e.currentTarget.style.borderColor = '#C8D9EF' }}
              />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
            <button type="button" onClick={onClose} style={S.btnCancel}>Cancel</button>
            <button type="submit" disabled={saving} style={S.btnPrimary(saving)}>
              {saving ? 'Adding…' : 'Add Contract'}
            </button>
          </div>
        </form>
      </div>
    </Overlay>
  )
}

// ── Edit Contract Modal ───────────────────────────────────────────

function EditContractModal({
  form, saving, onChange, onSubmit, onClose,
}: {
  form: { tpa_name: string; expiry_date: string; contractStatus: string }; saving: boolean
  onChange: (p: Partial<typeof form>) => void
  onSubmit: (e: FormEvent) => void; onClose: () => void
}) {
  return (
    <Overlay onClose={onClose}>
      <div style={S.panel()}>
        <div style={S.modalHeader}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0D1B2E' }}>Edit Contract</h2>
          <CloseBtn onClose={onClose} />
        </div>
        <form onSubmit={onSubmit} style={{ padding: '18px 20px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={S.label}>TPA Name</label>
            <input type="text" required value={form.tpa_name}
              onChange={e => onChange({ tpa_name: e.target.value })}
              style={S.input}
              onFocus={e => { e.currentTarget.style.borderColor = '#1A5FAD' }}
              onBlur={e  => { e.currentTarget.style.borderColor = '#C8D9EF' }}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={S.label}>Expiry Date</label>
              <input type="date" required value={form.expiry_date}
                onChange={e => onChange({ expiry_date: e.target.value })}
                style={S.input}
                onFocus={e => { e.currentTarget.style.borderColor = '#1A5FAD' }}
                onBlur={e  => { e.currentTarget.style.borderColor = '#C8D9EF' }}
              />
            </div>
            <div>
              <label style={S.label}>Status</label>
              <select value={form.contractStatus}
                onChange={e => onChange({ contractStatus: e.target.value })}
                style={{ ...S.input, cursor: 'pointer', appearance: 'auto' }}
              >
                <option value="active">Active</option>
                <option value="expired">Expired</option>
                <option value="terminated">Terminated</option>
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
            <button type="button" onClick={onClose} style={S.btnCancel}>Cancel</button>
            <button type="submit" disabled={saving} style={S.btnPrimary(saving)}>
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </Overlay>
  )
}

// ── Add Specialty Modal ───────────────────────────────────────────

function AddSpecialtyModal({
  value, saving, onChange, onSubmit, onClose,
}: {
  value: string; saving: boolean; onChange: (v: string) => void
  onSubmit: (e: FormEvent) => void; onClose: () => void
}) {
  return (
    <Overlay onClose={onClose}>
      <div style={{ ...S.panel(), maxWidth: 360 }}>
        <div style={S.modalHeader}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0D1B2E' }}>Add Specialty</h2>
          <CloseBtn onClose={onClose} />
        </div>
        <form onSubmit={onSubmit} style={{ padding: '18px 20px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={S.label}>Specialty Name</label>
            <input type="text" required autoFocus placeholder="e.g. Cardiology"
              value={value} onChange={e => onChange(e.target.value)}
              style={S.input}
              onFocus={e => { e.currentTarget.style.borderColor = '#1A5FAD' }}
              onBlur={e  => { e.currentTarget.style.borderColor = '#C8D9EF' }}
            />
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button type="button" onClick={onClose} style={S.btnCancel}>Cancel</button>
            <button type="submit" disabled={saving} style={S.btnPrimary(saving)}>
              {saving ? 'Adding…' : 'Add Specialty'}
            </button>
          </div>
        </form>
      </div>
    </Overlay>
  )
}

// ── Status badges ─────────────────────────────────────────────────

function HospStatusBadge({ status }: { status: string }) {
  const m: Record<string, [string, string]> = {
    active:       ['#DCFCE7', '#15803D'],
    suspended:    ['#FEF3C7', '#B45309'],
    deempanelled: ['#FEE2E2', '#B91C1C'],
  }
  const [bg, color] = m[status] ?? ['#F1F5F9', '#475569']
  return (
    <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, textTransform: 'capitalize', backgroundColor: bg, color }}>
      {status}
    </span>
  )
}

function ContractStatusBadge({ status }: { status: string }) {
  const m: Record<string, [string, string]> = {
    active:     ['#DCFCE7', '#15803D'],
    expired:    ['#FEE2E2', '#B91C1C'],
    terminated: ['#FEF3C7', '#B45309'],
  }
  const [bg, color] = m[status] ?? ['#F1F5F9', '#475569']
  return (
    <span style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 20, fontSize: 11, fontWeight: 600, textTransform: 'capitalize', backgroundColor: bg, color }}>
      {status}
    </span>
  )
}

function AuditActionBadge({ action }: { action: string }) {
  const m: Record<string, [string, string]> = {
    created:      ['#EEF4FB', '#1A5FAD'],
    updated:      ['#FEF9EC', '#B45309'],
    deempanelled: ['#FEE2E2', '#B91C1C'],
  }
  const [bg, color] = m[action] ?? ['#F1F5F9', '#475569']
  return (
    <span style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 20, fontSize: 11, fontWeight: 600, textTransform: 'capitalize', backgroundColor: bg, color }}>
      {action}
    </span>
  )
}

// ── Skeleton row ──────────────────────────────────────────────────

function SkelRow({ cols }: { cols: number[] }) {
  return (
    <tr>
      {cols.map((w, i) => (
        <td key={i} style={{ padding: '12px 16px' }}>
          <div style={{ height: 12, width: w, borderRadius: 6, backgroundColor: '#E8EEF5' }} />
        </td>
      ))}
    </tr>
  )
}

// ── Tab: Details ──────────────────────────────────────────────────

function DetailsTab({ h }: { h: Hospital }) {
  const cells = [
    ['Address',      h.address],
    ['City / State', `${h.city}, ${h.state}`],
    ['Pincode',      h.pincode],
    ['Beds',         String(h.beds_count)],
    ['Cashless',     h.cashless_enabled ? 'Yes' : 'No'],
    ['Empanelled on', fmt(h.empanelled_at)],
  ]
  return (
    <div style={{
      display: 'grid', gridTemplateColumns: '1fr 1fr',
      border: '1px solid #C8D9EF', borderRadius: 10, overflow: 'hidden',
      backgroundColor: '#fff',
    }}>
      {cells.map(([label, value], i) => (
        <div key={label} style={{
          padding: '16px 20px',
          borderRight:  i % 2 === 0 ? '1px solid #C8D9EF' : 'none',
          borderBottom: i < cells.length - 2 ? '1px solid #C8D9EF' : 'none',
        }}>
          <p style={{ margin: '0 0 4px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#5A6E8A' }}>
            {label}
          </p>
          <p style={{ margin: 0, fontSize: 14, fontWeight: 500, color: '#0D1B2E' }}>{value}</p>
        </div>
      ))}
    </div>
  )
}

// ── Tab: Contracts ────────────────────────────────────────────────

function ContractsTab({
  hospitalId, onAddClick, onEditClick,
}: {
  hospitalId: string
  onAddClick: () => void
  onEditClick: (c: Contract) => void
}) {
  const { data: contracts = [], isLoading } = useQuery({
    queryKey: ['hospital-contracts', hospitalId],
    queryFn: () => api.get<Contract[]>(`/hospitals/${hospitalId}/contracts`).then(r => r.data),
  })

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
        <button onClick={onAddClick} style={{
          padding: '7px 16px', backgroundColor: '#1A5FAD', color: '#fff',
          border: 'none', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer',
        }}>+ Add Contract</button>
      </div>
      <div style={{ backgroundColor: '#fff', border: '1px solid #C8D9EF', borderRadius: 10, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ backgroundColor: '#F8FAFD' }}>
              {['TPA Name', 'Start Date', 'Expiry Date', 'Status', ''].map(h => (
                <th key={h} style={{
                  padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 700,
                  textTransform: 'uppercase', letterSpacing: '0.07em', color: '#5A6E8A',
                  borderBottom: '1px solid #C8D9EF',
                }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading && Array.from({ length: 3 }).map((_, i) => <SkelRow key={i} cols={[160, 90, 90, 70, 30]} />)}
            {!isLoading && contracts.length === 0 && (
              <tr><td colSpan={5} style={{ padding: '32px 16px', textAlign: 'center', color: '#5A6E8A' }}>No contracts yet.</td></tr>
            )}
            {!isLoading && contracts.map((c, i) => (
              <tr key={c.id} style={{ borderBottom: i < contracts.length - 1 ? '1px solid #EEF4FB' : 'none' }}>
                <td style={{ padding: '11px 16px', fontWeight: 500, color: '#0D1B2E' }}>{c.tpa_name}</td>
                <td style={{ padding: '11px 16px', color: '#5A6E8A' }}>{fmt(c.start_date)}</td>
                <td style={{ padding: '11px 16px', color: '#5A6E8A' }}>{fmt(c.expiry_date)}</td>
                <td style={{ padding: '11px 16px' }}><ContractStatusBadge status={c.status} /></td>
                <td style={{ padding: '11px 16px' }}>
                  <button onClick={() => onEditClick(c)} title="Edit contract" style={{
                    width: 28, height: 28, border: 'none', borderRadius: 6,
                    backgroundColor: '#F0F4FB', color: '#5A6E8A', fontSize: 13,
                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>✎</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Tab: Specialties ──────────────────────────────────────────────

function SpecialtiesTab({ hospitalId, onAddClick }: { hospitalId: string; onAddClick: () => void }) {
  const { data: specialties = [], isLoading } = useQuery({
    queryKey: ['hospital-specialties', hospitalId],
    queryFn: () => api.get<Specialty[]>(`/hospitals/${hospitalId}/specialties`).then(r => r.data),
  })

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
        <button onClick={onAddClick} style={{
          padding: '7px 16px', backgroundColor: '#1A5FAD', color: '#fff',
          border: 'none', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer',
        }}>+ Add Specialty</button>
      </div>
      <div style={{
        backgroundColor: '#fff', border: '1px solid #C8D9EF', borderRadius: 10,
        padding: '20px', minHeight: 80,
      }}>
        {isLoading && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} style={{ height: 30, width: [100, 80, 120, 90, 110][i], borderRadius: 20, backgroundColor: '#E8EEF5' }} />
            ))}
          </div>
        )}
        {!isLoading && specialties.length === 0 && (
          <p style={{ margin: 0, color: '#5A6E8A', fontSize: 13, textAlign: 'center', padding: '12px 0' }}>
            No specialties added yet.
          </p>
        )}
        {!isLoading && specialties.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {specialties.map(s => (
              <span key={s.id} style={{
                padding: '6px 14px', backgroundColor: '#EEF4FB', color: '#1A5FAD',
                borderRadius: 20, fontSize: 13, fontWeight: 500,
                border: '1px solid #C8D9EF',
              }}>
                {s.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Tab: Audit Log ────────────────────────────────────────────────

function AuditLogTab({ hospitalId }: { hospitalId: string }) {
  const { data: entries = [], isLoading, isError } = useQuery({
    queryKey: ['hospital-audit', hospitalId],
    queryFn: () => api.get<AuditEntry[]>(`/hospitals/${hospitalId}/audit-logs`).then(r => r.data),
  })

  return (
    <div style={{ backgroundColor: '#fff', border: '1px solid #C8D9EF', borderRadius: 10, overflow: 'hidden' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ backgroundColor: '#F8FAFD' }}>
            {['Action', 'Note', 'Changed by', 'Timestamp'].map(h => (
              <th key={h} style={{
                padding: '10px 16px', textAlign: 'left', fontSize: 11, fontWeight: 700,
                textTransform: 'uppercase', letterSpacing: '0.07em', color: '#5A6E8A',
                borderBottom: '1px solid #C8D9EF',
              }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {isLoading && Array.from({ length: 4 }).map((_, i) => <SkelRow key={i} cols={[80, 180, 120, 130]} />)}
          {isError && (
            <tr><td colSpan={4} style={{ padding: '24px 16px', textAlign: 'center', color: '#B91C1C' }}>Failed to load audit log.</td></tr>
          )}
          {!isLoading && !isError && entries.length === 0 && (
            <tr><td colSpan={4} style={{ padding: '32px 16px', textAlign: 'center', color: '#5A6E8A' }}>No audit entries yet.</td></tr>
          )}
          {!isLoading && !isError && entries.map((e, i) => (
            <tr key={e.id} style={{ borderBottom: i < entries.length - 1 ? '1px solid #EEF4FB' : 'none' }}>
              <td style={{ padding: '11px 16px' }}><AuditActionBadge action={e.action} /></td>
              <td style={{ padding: '11px 16px', color: '#5A6E8A', maxWidth: 260 }}>
                {e.note ?? <span style={{ color: '#C8D9EF' }}>—</span>}
              </td>
              <td style={{ padding: '11px 16px', color: '#0D1B2E', fontWeight: 500 }}>{e.changed_by}</td>
              <td style={{ padding: '11px 16px', color: '#5A6E8A', whiteSpace: 'nowrap' }}>{fmtTs(e.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────

const TABS: { id: TabId; label: string }[] = [
  { id: 'details',    label: 'Details' },
  { id: 'contracts',  label: 'Contracts' },
  { id: 'specialties',label: 'Specialties' },
  { id: 'audit',      label: 'Audit Log' },
]

export default function HospitalDetailPage() {
  const { id }       = useParams<{ id: string }>()
  const navigate     = useNavigate()
  const queryClient  = useQueryClient()

  const [activeTab, setActiveTab] = useState<TabId>('details')

  // Toast
  const [toast, setToast]     = useState<{ text: string; ok: boolean } | null>(null)
  const toastTimer             = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  function showToast(text: string, ok = true) {
    clearTimeout(toastTimer.current)
    setToast({ text, ok })
    toastTimer.current = setTimeout(() => setToast(null), 3000)
  }
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  // Modal state
  const [editHospOpen,   setEditHospOpen]   = useState(false)
  const [deempanelOpen,  setDeempanelOpen]  = useState(false)
  const [deempanelReason,setDeempanelReason]= useState('')
  const [addContractOpen,setAddContractOpen]= useState(false)
  const [editContract,   setEditContract]   = useState<Contract | null>(null)
  const [addSpecOpen,    setAddSpecOpen]    = useState(false)

  // Form state
  const [hospForm,     setHospForm]     = useState<HospForm>(EMPTY_HOSP)
  const [contractAdd,  setContractAdd]  = useState({ tpa_name: '', start_date: '', expiry_date: '' })
  const [contractEdit, setContractEdit] = useState({ tpa_name: '', expiry_date: '', contractStatus: 'active' })
  const [specialtyName,setSpecialtyName]= useState('')

  // ── Queries ──────────────────────────────────────────────────
  const { data: hospital, isLoading, isError } = useQuery({
    queryKey: ['hospital', id],
    queryFn: () => api.get<Hospital>(`/hospitals/${id}`).then(r => r.data),
    enabled: !!id,
  })

  // ── Mutations ─────────────────────────────────────────────────
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['hospital', id] })
    queryClient.invalidateQueries({ queryKey: ['hospitals'] })
  }

  const updateHosp = useMutation({
    mutationFn: (payload: object) => api.patch(`/hospitals/${id}`, payload).then(r => r.data),
    onSuccess: () => { invalidate(); setEditHospOpen(false); showToast('Hospital updated') },
    onError:   () => showToast('Failed to update hospital', false),
  })

  const deempanel = useMutation({
    mutationFn: (reason: string) => api.delete(`/hospitals/${id}`, { data: { reason } }).then(r => r.data),
    onSuccess: () => { invalidate(); setDeempanelOpen(false); setDeempanelReason(''); showToast('Hospital deempanelled') },
    onError:   () => showToast('Failed to deempanel', false),
  })

  const addContract = useMutation({
    mutationFn: (payload: object) => api.post(`/hospitals/${id}/contracts`, payload).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hospital-contracts', id] })
      setAddContractOpen(false)
      setContractAdd({ tpa_name: '', start_date: '', expiry_date: '' })
      showToast('Contract added')
    },
    onError: () => showToast('Failed to add contract', false),
  })

  const editContractMut = useMutation({
    mutationFn: ({ cid, payload }: { cid: string; payload: object }) =>
      api.patch(`/contracts/${cid}`, payload).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hospital-contracts', id] })
      setEditContract(null)
      showToast('Contract updated')
    },
    onError: () => showToast('Failed to update contract', false),
  })

  const addSpecialty = useMutation({
    mutationFn: (name: string) => api.post(`/hospitals/${id}/specialties`, { name }).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hospital-specialties', id] })
      setAddSpecOpen(false)
      setSpecialtyName('')
      showToast('Specialty added')
    },
    onError: () => showToast('Failed to add specialty', false),
  })

  // ── Modal open helpers ────────────────────────────────────────
  function openEditHosp() {
    if (!hospital) return
    setHospForm({
      name: hospital.name, address: hospital.address, city: hospital.city,
      state: hospital.state, pincode: hospital.pincode,
      beds_count: String(hospital.beds_count),
      cashless_enabled: hospital.cashless_enabled,
      empanelled_at: hospital.empanelled_at,
    })
    setEditHospOpen(true)
  }

  function openEditContract(c: Contract) {
    setContractEdit({ tpa_name: c.tpa_name, expiry_date: c.expiry_date, contractStatus: c.status })
    setEditContract(c)
  }

  // ── Submit handlers ───────────────────────────────────────────
  function submitHosp(e: FormEvent) {
    e.preventDefault()
    updateHosp.mutate({
      name: hospForm.name, address: hospForm.address, city: hospForm.city,
      state: hospForm.state, pincode: hospForm.pincode,
      beds_count: parseInt(hospForm.beds_count, 10),
      cashless_enabled: hospForm.cashless_enabled,
      empanelled_at: hospForm.empanelled_at,
    })
  }

  function submitContract(e: FormEvent) {
    e.preventDefault()
    addContract.mutate(contractAdd)
  }

  function submitContractEdit(e: FormEvent) {
    e.preventDefault()
    if (!editContract) return
    editContractMut.mutate({
      cid: editContract.id,
      payload: {
        tpa_name: contractEdit.tpa_name,
        expiry_date: contractEdit.expiry_date,
        status: contractEdit.contractStatus,
      },
    })
  }

  function submitSpecialty(e: FormEvent) {
    e.preventDefault()
    addSpecialty.mutate(specialtyName.trim())
  }

  // ── Loading / error ──────────────────────────────────────────
  if (isLoading) {
    return (
      <div style={{ maxWidth: 860 }}>
        <div style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
          <div style={{ height: 24, width: 80, borderRadius: 6, backgroundColor: '#E8EEF5' }} />
          <div style={{ flex: 1, height: 24, borderRadius: 6, backgroundColor: '#E8EEF5' }} />
        </div>
        <div style={{ display: 'flex', gap: 24, marginBottom: 24 }}>
          {TABS.map(t => <div key={t.id} style={{ height: 14, width: 70, borderRadius: 4, backgroundColor: '#E8EEF5' }} />)}
        </div>
        <div style={{ height: 200, borderRadius: 10, backgroundColor: '#F8FAFD', border: '1px solid #C8D9EF' }} />
      </div>
    )
  }

  if (isError || !hospital) {
    return <p style={{ color: '#B91C1C', fontSize: 14 }}>Hospital not found.</p>
  }

  return (
    <>
      <style>{`@keyframes toast-in { from { opacity:0; transform:translateX(-50%) translateY(8px); } to { opacity:1; transform:translateX(-50%) translateY(0); } }`}</style>
      {toast && <Toast {...toast} />}

      {editHospOpen   && <EditHospitalModal form={hospForm} saving={updateHosp.isPending} onChange={p => setHospForm(f => ({ ...f, ...p }))} onSubmit={submitHosp} onClose={() => setEditHospOpen(false)} />}
      {deempanelOpen  && <DeempanelDialog hospitalName={hospital.name} reason={deempanelReason} saving={deempanel.isPending} onReasonChange={setDeempanelReason} onConfirm={() => deempanel.mutate(deempanelReason)} onClose={() => { setDeempanelOpen(false); setDeempanelReason('') }} />}
      {addContractOpen && <AddContractModal form={contractAdd} saving={addContract.isPending} onChange={p => setContractAdd(f => ({ ...f, ...p }))} onSubmit={submitContract} onClose={() => setAddContractOpen(false)} />}
      {editContract   && <EditContractModal form={contractEdit} saving={editContractMut.isPending} onChange={p => setContractEdit(f => ({ ...f, ...p }))} onSubmit={submitContractEdit} onClose={() => setEditContract(null)} />}
      {addSpecOpen    && <AddSpecialtyModal value={specialtyName} saving={addSpecialty.isPending} onChange={setSpecialtyName} onSubmit={submitSpecialty} onClose={() => { setAddSpecOpen(false); setSpecialtyName('') }} />}

      <div style={{ maxWidth: 860 }}>
        {/* Top bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
          <button
            onClick={() => navigate('/hospitals')}
            style={{
              background: 'none', border: '1.5px solid #C8D9EF', borderRadius: 7,
              padding: '5px 12px', fontSize: 13, color: '#5A6E8A', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0,
            }}
          >
            ← Hospitals
          </button>

          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0D1B2E', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {hospital.name}
          </h2>

          <HospStatusBadge status={hospital.status} />

          <button onClick={openEditHosp} style={{
            padding: '6px 14px', backgroundColor: '#EEF4FB', color: '#1A5FAD',
            border: '1px solid #C8D9EF', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer',
          }}>Edit</button>

          <button onClick={() => setDeempanelOpen(true)} disabled={hospital.status === 'deempanelled'} style={{
            padding: '6px 14px', backgroundColor: '#FEE2E2', color: '#B91C1C',
            border: '1px solid #FCA5A5', borderRadius: 7, fontSize: 13, fontWeight: 600,
            cursor: hospital.status === 'deempanelled' ? 'not-allowed' : 'pointer',
            opacity: hospital.status === 'deempanelled' ? 0.5 : 1,
          }}>Deempanel</button>
        </div>

        {/* Tab bar */}
        <div style={{
          display: 'flex', gap: 0, borderBottom: '1px solid #C8D9EF',
          marginBottom: 20, overflowX: 'auto',
        }}>
          {TABS.map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)} style={{
              padding: '10px 18px', background: 'none', border: 'none',
              borderBottom: activeTab === tab.id ? '2px solid #1A5FAD' : '2px solid transparent',
              color: activeTab === tab.id ? '#1A5FAD' : '#5A6E8A',
              fontWeight: activeTab === tab.id ? 700 : 500,
              fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap',
              transition: 'color 0.15s',
              marginBottom: -1,
            }}>
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        {activeTab === 'details'     && <DetailsTab h={hospital} />}
        {activeTab === 'contracts'   && <ContractsTab hospitalId={hospital.id} onAddClick={() => setAddContractOpen(true)} onEditClick={openEditContract} />}
        {activeTab === 'specialties' && <SpecialtiesTab hospitalId={hospital.id} onAddClick={() => setAddSpecOpen(true)} />}
        {activeTab === 'audit'       && <AuditLogTab hospitalId={hospital.id} />}
      </div>
    </>
  )
}
