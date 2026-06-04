import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../api/client'

// ── Types ────────────────────────────────────────────────────────

interface Hospital {
  id: string
  name: string
  address: string
  city: string
  state: string
  pincode: string
  beds_count: number
  cashless_enabled: boolean
  status: 'active' | 'suspended' | 'deempanelled'
  empanelled_at: string
  created_at: string
  updated_at: string
}

interface HospitalForm {
  name: string
  address: string
  city: string
  state: string
  pincode: string
  beds_count: string
  cashless_enabled: boolean
  empanelled_at: string
}

const EMPTY_FORM: HospitalForm = {
  name: '', address: '', city: '', state: '',
  pincode: '', beds_count: '', cashless_enabled: false, empanelled_at: '',
}

// ── Toast ────────────────────────────────────────────────────────

interface ToastState { text: string; ok: boolean }

function Toast({ toast }: { toast: ToastState }) {
  return (
    <div
      style={{
        position: 'fixed',
        bottom: 88,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 2000,
        backgroundColor: toast.ok ? '#15803D' : '#B91C1C',
        color: '#fff',
        padding: '10px 20px',
        borderRadius: 8,
        fontSize: 13,
        fontWeight: 500,
        boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
        whiteSpace: 'nowrap',
        pointerEvents: 'none',
        animation: 'toast-in 0.18s ease',
      }}
    >
      {toast.text}
    </div>
  )
}

// ── Modal ────────────────────────────────────────────────────────

interface ModalProps {
  mode: 'add' | 'edit'
  form: HospitalForm
  saving: boolean
  onChange: (f: Partial<HospitalForm>) => void
  onSubmit: (e: FormEvent) => void
  onClose: () => void
}

function HospitalModal({ mode, form, saving, onChange, onSubmit, onClose }: ModalProps) {
  const overlayRef = useRef<HTMLDivElement>(null)

  // Close on overlay click
  function handleOverlay(e: React.MouseEvent) {
    if (e.target === overlayRef.current) onClose()
  }

  const fields: Array<{
    key: keyof HospitalForm
    label: string
    type?: string
    placeholder?: string
    maxLength?: number
  }> = [
    { key: 'name',         label: 'Hospital Name',  placeholder: 'e.g. Apollo Hospital' },
    { key: 'address',      label: 'Address',         placeholder: 'Street address' },
    { key: 'city',         label: 'City',            placeholder: 'Mumbai' },
    { key: 'state',        label: 'State',           placeholder: 'Maharashtra' },
    { key: 'pincode',      label: 'Pincode',         placeholder: '400001', maxLength: 6 },
    { key: 'beds_count',   label: 'Number of Beds',  placeholder: '200', type: 'number' },
    { key: 'empanelled_at',label: 'Empanelment Date',type: 'date' },
  ]

  return (
    <div
      ref={overlayRef}
      onClick={handleOverlay}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(13,30,46,0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1500,
        padding: 16,
      }}
    >
      <div
        style={{
          backgroundColor: '#fff',
          borderRadius: 12,
          width: '100%',
          maxWidth: 480,
          maxHeight: '92vh',
          overflowY: 'auto',
          boxShadow: '0 16px 48px rgba(0,0,0,0.24)',
          borderTop: '4px solid #1A5FAD',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '18px 22px 14px',
            borderBottom: '1px solid #C8D9EF',
          }}
        >
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0D1B2E' }}>
            {mode === 'add' ? 'Add Hospital' : 'Edit Hospital'}
          </h2>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#5A6E8A', lineHeight: 1, padding: 2 }}
          >
            ✕
          </button>
        </div>

        {/* Form */}
        <form onSubmit={onSubmit} style={{ padding: '20px 22px 22px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 16px' }}>
            {fields.map(f => (
              <div key={f.key} style={{ gridColumn: f.key === 'address' || f.key === 'name' ? 'span 2' : 'span 1' }}>
                <label style={labelStyle}>{f.label}</label>
                <input
                  type={f.type ?? 'text'}
                  required
                  maxLength={f.maxLength}
                  placeholder={f.placeholder}
                  value={form[f.key] as string}
                  onChange={e => onChange({ [f.key]: e.target.value })}
                  style={inputStyle}
                  onFocus={e  => { e.currentTarget.style.borderColor = '#1A5FAD' }}
                  onBlur={e   => { e.currentTarget.style.borderColor = '#C8D9EF' }}
                />
              </div>
            ))}

            {/* Cashless toggle — full row */}
            <div style={{ gridColumn: 'span 2', display: 'flex', alignItems: 'center', gap: 12, paddingTop: 4 }}>
              <label style={{ ...labelStyle, marginBottom: 0 }}>Cashless Enabled</label>
              <button
                type="button"
                onClick={() => onChange({ cashless_enabled: !form.cashless_enabled })}
                style={{
                  width: 44,
                  height: 24,
                  borderRadius: 12,
                  border: 'none',
                  cursor: 'pointer',
                  backgroundColor: form.cashless_enabled ? '#1A5FAD' : '#C8D9EF',
                  position: 'relative',
                  transition: 'background 0.2s',
                  flexShrink: 0,
                }}
                aria-checked={form.cashless_enabled}
                role="switch"
              >
                <span
                  style={{
                    position: 'absolute',
                    top: 3,
                    left: form.cashless_enabled ? 23 : 3,
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    backgroundColor: '#fff',
                    transition: 'left 0.2s',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                  }}
                />
              </button>
              <span style={{ fontSize: 13, color: form.cashless_enabled ? '#1A5FAD' : '#5A6E8A', fontWeight: 500 }}>
                {form.cashless_enabled ? 'Yes' : 'No'}
              </span>
            </div>
          </div>

          {/* Footer buttons */}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 24 }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '8px 20px',
                borderRadius: 7,
                border: '1.5px solid #C8D9EF',
                backgroundColor: '#fff',
                color: '#5A6E8A',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{
                padding: '8px 22px',
                borderRadius: 7,
                border: 'none',
                backgroundColor: saving ? '#6B8FC4' : '#1A5FAD',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                cursor: saving ? 'not-allowed' : 'pointer',
                minWidth: 90,
              }}
            >
              {saving ? 'Saving…' : mode === 'add' ? 'Add Hospital' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Delete dialog ────────────────────────────────────────────────

interface DeleteDialogProps {
  hospitalName: string
  reason: string
  saving: boolean
  onReasonChange: (v: string) => void
  onConfirm: () => void
  onClose: () => void
}

function DeleteDialog({ hospitalName, reason, saving, onReasonChange, onConfirm, onClose }: DeleteDialogProps) {
  const overlayRef = useRef<HTMLDivElement>(null)
  function handleOverlay(e: React.MouseEvent) {
    if (e.target === overlayRef.current) onClose()
  }

  return (
    <div
      ref={overlayRef}
      onClick={handleOverlay}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(13,30,46,0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1600,
        padding: 16,
      }}
    >
      <div
        style={{
          backgroundColor: '#fff',
          borderRadius: 12,
          width: '100%',
          maxWidth: 400,
          boxShadow: '0 16px 48px rgba(0,0,0,0.24)',
          borderTop: '4px solid #DC2626',
          padding: '22px 24px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, marginBottom: 18 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              backgroundColor: '#FEE2E2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 18,
              flexShrink: 0,
            }}
          >
            ⚠
          </div>
          <div>
            <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700, color: '#0D1B2E' }}>
              Deempanel Hospital?
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: '#5A6E8A' }}>
              <strong style={{ color: '#0D1B2E' }}>{hospitalName}</strong> will be marked as
              deempanelled. Provide a reason below.
            </p>
          </div>
        </div>

        <div style={{ marginBottom: 20 }}>
          <label style={labelStyle}>Reason (required)</label>
          <textarea
            required
            value={reason}
            onChange={e => onReasonChange(e.target.value)}
            placeholder="e.g. Failed empanelment audit, non-compliant facilities…"
            rows={3}
            style={{
              ...inputStyle,
              resize: 'vertical',
              minHeight: 72,
              fontFamily: 'inherit',
            }}
            onFocus={e  => { e.currentTarget.style.borderColor = '#DC2626' }}
            onBlur={e   => { e.currentTarget.style.borderColor = '#C8D9EF' }}
          />
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            style={{
              padding: '8px 20px',
              borderRadius: 7,
              border: '1.5px solid #C8D9EF',
              backgroundColor: '#fff',
              color: '#5A6E8A',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={saving || !reason.trim()}
            style={{
              padding: '8px 22px',
              borderRadius: 7,
              border: 'none',
              backgroundColor: saving || !reason.trim() ? '#F5A3A3' : '#DC2626',
              color: '#fff',
              fontSize: 13,
              fontWeight: 600,
              cursor: saving || !reason.trim() ? 'not-allowed' : 'pointer',
            }}
          >
            {saving ? 'Processing…' : 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Main page ────────────────────────────────────────────────────

export default function HospitalsPage() {
  const navigate     = useNavigate()
  const queryClient  = useQueryClient()

  // Filter state
  const [search,   setSearch]   = useState('')
  const [status,   setStatus]   = useState('')
  const [cashless, setCashless] = useState('')

  // Modal state
  const [modalMode, setModalMode]     = useState<'add' | 'edit'>('add')
  const [modalOpen, setModalOpen]     = useState(false)
  const [editTarget, setEditTarget]   = useState<Hospital | null>(null)
  const [form, setForm]               = useState<HospitalForm>(EMPTY_FORM)

  // Delete dialog state
  const [deleteTarget, setDeleteTarget] = useState<Hospital | null>(null)
  const [deleteReason, setDeleteReason] = useState('')

  // Toast
  const [toast, setToast]     = useState<ToastState | null>(null)
  const toastTimer             = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  function showToast(text: string, ok = true) {
    clearTimeout(toastTimer.current)
    setToast({ text, ok })
    toastTimer.current = setTimeout(() => setToast(null), 3000)
  }

  // Cleanup timer on unmount
  useEffect(() => () => clearTimeout(toastTimer.current), [])

  // ── Query ──────────────────────────────────────────────────────
  const { data, isLoading, isError } = useQuery({
    queryKey: ['hospitals'],
    queryFn: async () => {
      const res = await api.get<{ items: Hospital[]; total: number }>('/hospitals/?limit=500')
      return res.data
    },
  })

  // Client-side filtering
  const filtered = (data?.items ?? []).filter(h => {
    const q = search.toLowerCase()
    const matchSearch  = !q || h.name.toLowerCase().includes(q) || h.city.toLowerCase().includes(q)
    const matchStatus  = !status  || h.status === status
    const matchCash    = !cashless
                         || (cashless === 'yes' && h.cashless_enabled)
                         || (cashless === 'no'  && !h.cashless_enabled)
    return matchSearch && matchStatus && matchCash
  })

  // ── Mutations ──────────────────────────────────────────────────
  const createMutation = useMutation({
    mutationFn: (payload: object) => api.post('/hospitals/', payload).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hospitals'] })
      setModalOpen(false)
      showToast('Hospital added successfully')
    },
    onError: () => showToast('Failed to add hospital', false),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: object }) =>
      api.patch(`/hospitals/${id}`, payload).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hospitals'] })
      setModalOpen(false)
      showToast('Hospital updated successfully')
    },
    onError: () => showToast('Failed to update hospital', false),
  })

  const deleteMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.delete(`/hospitals/${id}`, { data: { reason } }).then(r => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['hospitals'] })
      setDeleteTarget(null)
      setDeleteReason('')
      showToast('Hospital deempanelled')
    },
    onError: () => showToast('Failed to deempanel hospital', false),
  })

  // ── Modal helpers ──────────────────────────────────────────────
  function openAdd() {
    setForm(EMPTY_FORM)
    setModalMode('add')
    setEditTarget(null)
    setModalOpen(true)
  }

  function openEdit(h: Hospital) {
    setForm({
      name:             h.name,
      address:          h.address,
      city:             h.city,
      state:            h.state,
      pincode:          h.pincode,
      beds_count:       String(h.beds_count),
      cashless_enabled: h.cashless_enabled,
      empanelled_at:    h.empanelled_at,
    })
    setModalMode('edit')
    setEditTarget(h)
    setModalOpen(true)
  }

  function handleModalSubmit(e: FormEvent) {
    e.preventDefault()
    const payload = {
      name:             form.name,
      address:          form.address,
      city:             form.city,
      state:            form.state,
      pincode:          form.pincode,
      beds_count:       parseInt(form.beds_count, 10),
      cashless_enabled: form.cashless_enabled,
      empanelled_at:    form.empanelled_at,
    }
    if (modalMode === 'add') {
      createMutation.mutate(payload)
    } else if (editTarget) {
      updateMutation.mutate({ id: editTarget.id, payload })
    }
  }

  const saving = createMutation.isPending || updateMutation.isPending

  // ── Render ─────────────────────────────────────────────────────
  return (
    <>
      <style>{`@keyframes toast-in { from { opacity:0; transform:translateX(-50%) translateY(8px); } to { opacity:1; transform:translateX(-50%) translateY(0); } }`}</style>

      {toast && <Toast toast={toast} />}

      {modalOpen && (
        <HospitalModal
          mode={modalMode}
          form={form}
          saving={saving}
          onChange={partial => setForm(prev => ({ ...prev, ...partial }))}
          onSubmit={handleModalSubmit}
          onClose={() => setModalOpen(false)}
        />
      )}

      {deleteTarget && (
        <DeleteDialog
          hospitalName={deleteTarget.name}
          reason={deleteReason}
          saving={deleteMutation.isPending}
          onReasonChange={setDeleteReason}
          onConfirm={() => deleteMutation.mutate({ id: deleteTarget.id, reason: deleteReason })}
          onClose={() => { setDeleteTarget(null); setDeleteReason('') }}
        />
      )}

      <div style={{ maxWidth: 1000 }}>
        {/* Page header */}
        <div style={{ marginBottom: 20 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0D1B2E' }}>Hospitals</h2>
          <p style={{ margin: '3px 0 0', fontSize: 13, color: '#5A6E8A' }}>
            {data?.total ?? 0} registered
          </p>
        </div>

        {/* Filter bar */}
        <div
          style={{
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            marginBottom: 18,
            flexWrap: 'wrap',
          }}
        >
          {/* Search */}
          <div style={{ position: 'relative', flex: '1 1 220px', minWidth: 180 }}>
            <span
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#5A6E8A',
                fontSize: 14,
                pointerEvents: 'none',
              }}
            >
              🔍
            </span>
            <input
              type="text"
              placeholder="Search by name or city…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ ...inputStyle, paddingLeft: 32 }}
              onFocus={e => { e.currentTarget.style.borderColor = '#1A5FAD' }}
              onBlur={e  => { e.currentTarget.style.borderColor = '#C8D9EF' }}
            />
          </div>

          {/* Status filter */}
          <select
            value={status}
            onChange={e => setStatus(e.target.value)}
            style={selectStyle}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="deempanelled">Deempanelled</option>
          </select>

          {/* Cashless filter */}
          <select
            value={cashless}
            onChange={e => setCashless(e.target.value)}
            style={selectStyle}
          >
            <option value="">Cashless: All</option>
            <option value="yes">Cashless: Yes</option>
            <option value="no">Cashless: No</option>
          </select>

          {/* Spacer */}
          <div style={{ flex: 1 }} />

          {/* Add hospital button */}
          <button
            onClick={openAdd}
            style={{
              padding: '8px 18px',
              backgroundColor: '#F5C500',
              border: 'none',
              borderRadius: 7,
              fontSize: 13,
              fontWeight: 700,
              color: '#0D1B2E',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              boxShadow: '0 1px 4px rgba(245,197,0,0.35)',
              transition: 'background 0.15s',
            }}
            onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#D4A900' }}
            onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#F5C500' }}
          >
            + Add Hospital
          </button>
        </div>

        {/* Table */}
        <div
          style={{
            backgroundColor: '#fff',
            border: '1px solid #C8D9EF',
            borderRadius: 10,
            overflow: 'hidden',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ backgroundColor: '#F8FAFD' }}>
                {['Hospital', 'City / State', 'Beds', 'Cashless', 'Status', 'Actions'].map(h => (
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
              {isLoading && (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid #EEF4FB' }}>
                    {[180, 100, 50, 70, 80, 80].map((w, j) => (
                      <td key={j} style={{ padding: '13px 16px' }}>
                        <div style={{ height: 12, width: w, borderRadius: 6, backgroundColor: '#E8EEF5' }} />
                      </td>
                    ))}
                  </tr>
                ))
              )}

              {isError && (
                <tr>
                  <td colSpan={6} style={{ padding: '32px 16px', textAlign: 'center', color: '#B91C1C' }}>
                    Failed to load hospitals.
                  </td>
                </tr>
              )}

              {!isLoading && !isError && filtered.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: '40px 16px', textAlign: 'center', color: '#5A6E8A' }}>
                    No hospitals match your filters.
                  </td>
                </tr>
              )}

              {!isLoading && !isError && filtered.map((h, i) => (
                <tr
                  key={h.id}
                  style={{
                    borderBottom: i < filtered.length - 1 ? '1px solid #EEF4FB' : 'none',
                    transition: 'background 0.1s',
                  }}
                  onMouseEnter={e => { (e.currentTarget as HTMLTableRowElement).style.backgroundColor = '#F8FAFD' }}
                  onMouseLeave={e => { (e.currentTarget as HTMLTableRowElement).style.backgroundColor = '' }}
                >
                  {/* Name */}
                  <td style={{ padding: '12px 16px' }}>
                    <button
                      onClick={() => navigate(`/hospitals/${h.id}`)}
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
                      {h.name}
                    </button>
                  </td>

                  {/* City / State */}
                  <td style={{ padding: '12px 16px', color: '#5A6E8A' }}>
                    {h.city}, {h.state}
                  </td>

                  {/* Beds */}
                  <td style={{ padding: '12px 16px', color: '#0D1B2E' }}>
                    {h.beds_count}
                  </td>

                  {/* Cashless */}
                  <td style={{ padding: '12px 16px' }}>
                    {h.cashless_enabled ? (
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '2px 9px',
                          borderRadius: 20,
                          fontSize: 11,
                          fontWeight: 600,
                          backgroundColor: '#EEF4FB',
                          color: '#1A5FAD',
                        }}
                      >
                        Yes
                      </span>
                    ) : (
                      <span style={{ color: '#5A6E8A', fontSize: 12 }}>No</span>
                    )}
                  </td>

                  {/* Status */}
                  <td style={{ padding: '12px 16px' }}>
                    <StatusBadge status={h.status} />
                  </td>

                  {/* Actions */}
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <IconBtn
                        title="View"
                        color="#1A5FAD"
                        bg="#EEF4FB"
                        onClick={() => navigate(`/hospitals/${h.id}`)}
                      >
                        👁
                      </IconBtn>
                      <IconBtn
                        title="Edit"
                        color="#5A6E8A"
                        bg="#F0F4FB"
                        onClick={() => openEdit(h)}
                      >
                        ✎
                      </IconBtn>
                      <IconBtn
                        title="Deempanel"
                        color="#B91C1C"
                        bg="#FEF2F2"
                        onClick={() => { setDeleteTarget(h); setDeleteReason('') }}
                      >
                        ✕
                      </IconBtn>
                    </div>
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

// ── Small helpers ────────────────────────────────────────────────

function IconBtn({
  children,
  title,
  color,
  bg,
  onClick,
}: {
  children: React.ReactNode
  title: string
  color: string
  bg: string
  onClick: () => void
}) {
  return (
    <button
      title={title}
      onClick={e => { e.stopPropagation(); onClick() }}
      style={{
        width: 28,
        height: 28,
        border: 'none',
        borderRadius: 6,
        backgroundColor: bg,
        color,
        fontSize: 13,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'filter 0.12s',
      }}
      onMouseEnter={e => { e.currentTarget.style.filter = 'brightness(0.92)' }}
      onMouseLeave={e => { e.currentTarget.style.filter = '' }}
    >
      {children}
    </button>
  )
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { bg: string; color: string }> = {
    active:       { bg: '#DCFCE7', color: '#15803D' },
    suspended:    { bg: '#FEF3C7', color: '#B45309' },
    deempanelled: { bg: '#FEE2E2', color: '#B91C1C' },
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

// ── Shared style objects ─────────────────────────────────────────

const inputStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '8px 11px',
  border: '1.5px solid #C8D9EF',
  borderRadius: 7,
  fontSize: 13,
  color: '#0D1B2E',
  outline: 'none',
  backgroundColor: '#fff',
  transition: 'border-color 0.15s',
}

const selectStyle: React.CSSProperties = {
  ...inputStyle,
  width: 'auto',
  paddingRight: 28,
  cursor: 'pointer',
  appearance: 'auto',
  flex: '0 0 auto',
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: '0.07em',
  textTransform: 'uppercase',
  color: '#5A6E8A',
  marginBottom: 5,
}
