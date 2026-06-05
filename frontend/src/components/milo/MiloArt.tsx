// ── Milo character art ────────────────────────────────────────────
// SVG + palette copied verbatim from the design reference
// (design_handoff_milo_widget/milo-widget.reference.html → functions
// `Milo`, `MiloFace`, `HeadGuts`). Do not redraw — adjust there, port here.
//
// Palette / helpers are kept module-local (not exported) so this file only
// exports React components, keeping react-refresh happy.

import { useId, type ReactElement } from 'react'

export type MiloShape = 'boxy' | 'round' | 'domed'
export type MiloTheme = 'ocean' | 'sunset' | 'grape' | 'mint'

interface ThemeDef {
  capeMain: string
  capeTrim: string
  eye:      string
  accent:   string
  glow:     string
}

const MILO_THEMES: Record<MiloTheme, ThemeDef> = {
  ocean:  { capeMain: '#218EB4', capeTrim: '#FFC93C', eye: '#5FE3FF', accent: '#FFC93C', glow: '#7FF0FF' },
  sunset: { capeMain: '#218EB4', capeTrim: '#FF8A3D', eye: '#FFD23F', accent: '#FF8A3D', glow: '#FFE08A' },
  grape:  { capeMain: '#218EB4', capeTrim: '#C9A6FF', eye: '#C9A6FF', accent: '#FFC93C', glow: '#E4D0FF' },
  mint:   { capeMain: '#218EB4', capeTrim: '#7CE0B0', eye: '#7CE0B0', accent: '#FFC93C', glow: '#B7F2D6' },
}

const BODY = { light: '#E2E8EE', mid: '#B9C4CE', dark: '#8E9BA8', line: '#6E7C8B', plate: '#33414F' }

function themeFor(theme: MiloTheme): ThemeDef {
  return MILO_THEMES[theme] ?? MILO_THEMES.ocean
}

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16)
  let r = (n >> 16) + amt
  let g = ((n >> 8) & 255) + amt
  let b = (n & 255) + amt
  r = Math.max(0, Math.min(255, r))
  g = Math.max(0, Math.min(255, g))
  b = Math.max(0, Math.min(255, b))
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)
}

/* head silhouette per shape */
function headPath(shape: MiloShape): ReactElement {
  if (shape === 'round') return <ellipse cx="110" cy="80" rx="46" ry="42" />
  if (shape === 'domed') return <rect x="64" y="40" width="92" height="80" rx="44" />
  return <rect x="66" y="44" width="88" height="74" rx="22" /> // boxy
}

function HeadGuts({ shape, t, blink, uid }: { shape: MiloShape; t: ThemeDef; blink: boolean; uid: string }) {
  return (
    <g className="milo-head">
      <line x1="110" y1="44" x2="110" y2="26" stroke={BODY.line} strokeWidth="4" strokeLinecap="round" />
      <circle className="milo-antenna" cx="110" cy="22" r="7" fill={t.accent} />
      <circle cx="110" cy="22" r="7" fill="none" stroke="rgba(0,0,0,.12)" strokeWidth="1.5" />
      <g fill={`url(#mh-${uid})`} stroke={BODY.line} strokeWidth="2.5">{headPath(shape)}</g>
      <circle cx="60" cy="84" r="8" fill={BODY.mid} stroke={BODY.line} strokeWidth="2.5" />
      <circle cx="160" cy="84" r="8" fill={BODY.mid} stroke={BODY.line} strokeWidth="2.5" />
      <circle cx="60" cy="84" r="3" fill={BODY.line} />
      <circle cx="160" cy="84" r="3" fill={BODY.line} />
      <rect x="76" y="60" width="68" height="44" rx="20" fill={BODY.plate} />
      <g className={blink ? 'milo-eyes blink' : 'milo-eyes'}>
        <circle cx="96" cy="80" r="9.5" fill={t.glow} opacity="0.35" />
        <circle cx="124" cy="80" r="9.5" fill={t.glow} opacity="0.35" />
        <circle cx="96" cy="80" r="6.5" fill={t.eye} />
        <circle cx="124" cy="80" r="6.5" fill={t.eye} />
        <circle cx="98" cy="78" r="2.2" fill="#fff" opacity="0.9" />
        <circle cx="126" cy="78" r="2.2" fill="#fff" opacity="0.9" />
      </g>
      <path d="M99 93 Q110 101 121 93" fill="none" stroke={t.eye} strokeWidth="3" strokeLinecap="round" opacity="0.9" />
    </g>
  )
}

/* FULL Milo — body, cape, waving arm, head */
export function Milo({
  theme = 'ocean',
  shape = 'boxy',
  waving = false,
  idle = true,
  blink = false,
  waveKey = 0,
}: {
  theme?:   MiloTheme
  shape?:   MiloShape
  waving?:  boolean
  idle?:    boolean
  blink?:   boolean
  waveKey?: number
}) {
  const t = themeFor(theme)
  // useId gives a stable, collision-free token; strip ':' so it's safe inside url(#…)
  const uid = 'm' + useId().replace(/:/g, '')
  return (
    <svg className={`milo ${idle ? 'milo-idle' : ''}`} viewBox="0 0 220 268" role="img" aria-label="Milo">
      <defs>
        <linearGradient id={`mh-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={BODY.light} /><stop offset="1" stopColor={BODY.mid} />
        </linearGradient>
        <linearGradient id={`mb-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={BODY.light} /><stop offset="1" stopColor={BODY.dark} />
        </linearGradient>
        <linearGradient id={`cp-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={t.capeMain} /><stop offset="1" stopColor={shade(t.capeMain, -22)} />
        </linearGradient>
        <filter id={`sf-${uid}`} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="rgba(20,40,60,.22)" />
        </filter>
      </defs>
      <g className="milo-floatgrp">
        {/* cape */}
        <g filter={`url(#sf-${uid})`}>
          <path d="M74 116 C54 150 44 196 50 236 C72 222 88 226 110 234 C132 226 148 222 170 236 C176 196 166 150 146 116 Z" fill={`url(#cp-${uid})`} />
          <path d="M50 236 C72 222 88 226 110 234 C132 226 148 222 170 236 L166 244 C146 230 132 234 110 242 C88 234 74 230 54 244 Z" fill={t.capeTrim} />
          <path d="M110 122 C100 160 100 200 110 232 C108 200 108 160 110 122 Z" fill="rgba(255,255,255,.14)" />
        </g>
        {/* body */}
        <g>
          <rect x="90" y="206" width="16" height="26" rx="8" fill={BODY.mid} stroke={BODY.line} strokeWidth="2.5" />
          <rect x="114" y="206" width="16" height="26" rx="8" fill={BODY.mid} stroke={BODY.line} strokeWidth="2.5" />
          <ellipse cx="98" cy="234" rx="14" ry="7" fill={BODY.dark} stroke={BODY.line} strokeWidth="2.5" />
          <ellipse cx="122" cy="234" rx="14" ry="7" fill={BODY.dark} stroke={BODY.line} strokeWidth="2.5" />
          <rect x="74" y="128" width="72" height="84" rx="28" fill={`url(#mb-${uid})`} stroke={BODY.line} strokeWidth="2.5" />
          <path d="M78 138 C92 124 128 124 142 138 L150 130 C132 116 88 116 70 130 Z" fill={t.capeMain} stroke={shade(t.capeMain, -22)} strokeWidth="2" />
          <path d="M104 132 L110 150 L116 132 Z" fill={t.capeTrim} />
          <rect x="90" y="150" width="40" height="40" rx="12" fill={BODY.plate} />
          <path className="milo-heart" d="M110 182 C103 175 95 171 95 164 C95 159 99 156 103 156 C106 156 109 158 110 161 C111 158 114 156 117 156 C121 156 125 159 125 164 C125 171 117 175 110 182 Z" fill={t.eye} />
        </g>
        {/* left arm */}
        <g>
          <rect x="56" y="140" width="16" height="50" rx="8" fill={BODY.mid} stroke={BODY.line} strokeWidth="2.5" />
          <circle cx="64" cy="194" r="11" fill={BODY.light} stroke={BODY.line} strokeWidth="2.5" />
        </g>
        {/* right arm (waves) */}
        <g key={waveKey} className={`milo-arm-right ${waving ? 'waving' : ''}`}>
          <rect x="146" y="118" width="16" height="52" rx="8" fill={BODY.mid} stroke={BODY.line} strokeWidth="2.5" transform="rotate(30 152 132)" />
          <circle cx="178" cy="104" r="12" fill={BODY.light} stroke={BODY.line} strokeWidth="2.5" />
          <circle cx="178" cy="96" r="3" fill={BODY.mid} />
        </g>
        <HeadGuts shape={shape} t={t} blink={blink} uid={uid} />
      </g>
    </svg>
  )
}

/* HEAD-ONLY mini Milo — for the bubble + chat message avatars */
export function MiloFace({
  theme = 'ocean',
  shape = 'boxy',
  blink = false,
}: {
  theme?: MiloTheme
  shape?: MiloShape
  blink?: boolean
}) {
  const t = themeFor(theme)
  // useId gives a stable, collision-free token; strip ':' so it's safe inside url(#…)
  const uid = 'f' + useId().replace(/:/g, '')
  return (
    <svg viewBox="46 8 128 122" role="img" aria-label="Milo" style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id={`mh-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={BODY.light} /><stop offset="1" stopColor={BODY.mid} />
        </linearGradient>
      </defs>
      <HeadGuts shape={shape} t={t} blink={blink} uid={uid} />
    </svg>
  )
}
