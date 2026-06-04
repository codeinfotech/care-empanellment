import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { login } from '../api/client'

export default function LoginPage() {
  const navigate               = useNavigate()
  const [email, setEmail]      = useState('')
  const [password, setPassword]= useState('')
  const [error, setError]      = useState('')
  const [loading, setLoading]  = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(email, password)
      navigate('/dashboard')
    } catch {
      setError('Invalid email or password. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      style={{ backgroundColor: '#0D2E6B' }}
      className="min-h-screen flex items-center justify-center px-4"
    >
      {/* Card */}
      <div
        style={{
          width: 320,
          backgroundColor: '#fff',
          borderRadius: 14,
          borderTop: '5px solid #1A5FAD',
          boxShadow: '0 8px 40px rgba(0,0,0,0.28)',
          overflow: 'hidden',
        }}
      >
        {/* Card body */}
        <div style={{ padding: '28px 28px 24px' }}>

          {/* Brand header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            {/* "care" badge */}
            <div
              style={{
                backgroundColor: '#F5C500',
                padding: '3px 9px',
                borderRadius: 4,
                fontStyle: 'italic',
                fontWeight: 800,
                fontSize: 20,
                color: '#0D1B2E',
                letterSpacing: '-0.5px',
                lineHeight: 1.3,
              }}
            >
              care
            </div>
            {/* Company name */}
            <div>
              <p style={{ margin: 0, fontWeight: 700, fontSize: 12, color: '#0D1B2E', letterSpacing: '0.5px' }}>
                HEALTH INSURANCE
              </p>
            </div>
          </div>

          <p style={{ margin: '0 0 24px', fontSize: 13, color: '#5A6E8A' }}>
            Hospital Empanelment Portal
          </p>

          {/* Form */}
          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: 16 }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: '#5A6E8A',
                  marginBottom: 6,
                }}
              >
                Email address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="admin@care.com"
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '9px 12px',
                  border: '1.5px solid #C8D9EF',
                  borderRadius: 7,
                  fontSize: 13,
                  color: '#0D1B2E',
                  outline: 'none',
                  transition: 'border-color 0.15s',
                }}
                onFocus={e => { e.currentTarget.style.borderColor = '#1A5FAD' }}
                onBlur={e  => { e.currentTarget.style.borderColor = '#C8D9EF' }}
              />
            </div>

            <div style={{ marginBottom: 20 }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: '#5A6E8A',
                  marginBottom: 6,
                }}
              >
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '9px 12px',
                  border: '1.5px solid #C8D9EF',
                  borderRadius: 7,
                  fontSize: 13,
                  color: '#0D1B2E',
                  outline: 'none',
                  transition: 'border-color 0.15s',
                }}
                onFocus={e => { e.currentTarget.style.borderColor = '#1A5FAD' }}
                onBlur={e  => { e.currentTarget.style.borderColor = '#C8D9EF' }}
              />
            </div>

            {error && (
              <div
                style={{
                  marginBottom: 16,
                  padding: '8px 12px',
                  backgroundColor: '#FFF1F1',
                  border: '1px solid #FFC5C5',
                  borderRadius: 7,
                  fontSize: 12,
                  color: '#CC2222',
                }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              style={{
                width: '100%',
                padding: '10px 0',
                backgroundColor: loading ? '#6B8FC4' : '#1A5FAD',
                color: '#fff',
                fontWeight: 600,
                fontSize: 14,
                border: 'none',
                borderRadius: 7,
                cursor: loading ? 'not-allowed' : 'pointer',
                transition: 'background-color 0.15s',
                letterSpacing: '0.02em',
              }}
              onMouseEnter={e => { if (!loading) e.currentTarget.style.backgroundColor = '#0D3F82' }}
              onMouseLeave={e => { if (!loading) e.currentTarget.style.backgroundColor = '#1A5FAD' }}
            >
              {loading ? 'Signing in…' : 'Sign in to portal'}
            </button>
          </form>
        </div>

        {/* Yellow bottom bar */}
        <div
          style={{
            height: 5,
            backgroundColor: '#F5C500',
            borderRadius: '0 0 14px 14px',
          }}
        />
      </div>
    </div>
  )
}
