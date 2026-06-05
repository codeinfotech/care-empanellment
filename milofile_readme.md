# Milo — Animated Hospital Assistant Widget

Milo is the floating AI chat widget built into the Care Health Insurance portal. It combines an animated robot mascot (pure CSS + SVG) with the full Groq-powered agentic backend — hospital lookups, contract management, document OCR, and natural language Q&A, all inside a single draggable panel.

---

## What it does

- **Chat with the AI agent** — ask questions about hospitals, contracts, specialties, or anything about the Care Insurance product catalogue. Milo routes the message to the right model automatically (local Ollama for knowledge, Groq for CRUD actions).
- **Drop a document** — drag a PDF or image of a hospital empanelment form into the chat. Milo OCRs it, structures the fields, and shows a confirmation card before creating the hospital record.
- **Suggestion chips** — quick-start prompts appear after the greeting so users don't have to type from scratch.
- **First-visit autoplay** — Milo opens automatically on first login (stored in `localStorage['milo_seen']`), waves, then transitions into the chat panel.

---

## File structure

```
frontend/src/components/milo/
├── assistant.ts       # All 14 tool definitions + executeTool dispatcher (the AI seam)
├── MiloArt.tsx        # SVG character: Milo (full body) + MiloFace (head only)
├── MiloChatBot.tsx    # Widget orchestrator — state machine, chat loop, OCR card
└── milo.css           # Scoped CSS — bubble → morph → chat panel transitions
```

Milo is mounted once inside `Layout.tsx` (authenticated routes only):

```tsx
import MiloChatBot from './milo/MiloChatBot'
// ...
<MiloChatBot />
```

---

## Animation state machine

The widget moves through four stages driven by `data-*` attributes on `.milo-dock`:

| Attribute | Values | Meaning |
|---|---|---|
| `data-open` | `0` / `1` | Widget closed / open |
| `data-stage` | `intro` / `chat` | Greeting wave playing / chat panel visible |
| `data-morph` | `settle` / `corner` / `pop` | Transition style for the morph animation |

CSS transitions (no JS animation library) handle all movement. The cape collapses into the header bar, Milo shrinks and docks into the top-left corner of the panel. `prefers-reduced-motion` disables all looping animations.

### Stage flow

```
[bubble]  → user clicks (or autoplay fires)
   ↓
[intro]   → Milo waves, greeting message appears (~1.1s)
   ↓
[morph]   → cape collapses into header (~1.1s CSS transition)
   ↓
[chat]    → full chat panel; input enabled
```

---

## Props (`MiloChatBot`)

| Prop | Type | Default | Description |
|---|---|---|---|
| `shape` | `'boxy' \| 'round' \| 'domed'` | `'boxy'` | Head shape of the SVG character |
| `theme` | `'ocean' \| 'sunset' \| 'grape' \| 'mint'` | `'ocean'` | Colour theme for cape + eyes |
| `morph` | `'settle' \| 'corner' \| 'pop'` | `'settle'` | Morph animation style |
| `autoplay` | `boolean` | `true` | Open automatically on first visit |

---

## Themes

| Theme | Cape | Trim / Eyes |
|---|---|---|
| `ocean` | `#218EB4` | `#FFC93C` / `#5FE3FF` |
| `sunset` | `#218EB4` | `#FF8A3D` / `#FFD23F` |
| `grape` | `#218EB4` | `#C9A6FF` / `#C9A6FF` |
| `mint` | `#218EB4` | `#7CE0B0` / `#7CE0B0` |

---

## CSS isolation

All custom properties and selectors are namespaced under `.milo-dock` — nothing leaks into the host page:

```css
.milo-dock {
  --milo-blue: #218EB4;
  --milo-yellow: #FFC93C;
  --milo-font-head: "Baloo 2", system-ui, sans-serif;
  --milo-font-body: "Nunito", system-ui, sans-serif;
  position: fixed; right: 24px; bottom: 24px; z-index: 2147483000;
}
```

Fonts (Baloo 2 + Nunito) are injected via a `<link>` tag once on first open (`ensureFonts()`) and only applied within `.milo-dock`.

---

## The AI seam (`assistant.ts`)

`assistant.ts` is the only file that knows about the backend. It exports:

- **`TOOLS`** — 14 OpenAI-format tool definitions (passed to Groq)
- **`executeTool(name, args, token)`** — dispatches each tool call to the correct REST endpoint and returns the result as a string
- **`SUGGESTIONS`** — the quick-start chip labels shown after the greeting
- **`ACCEPTED_FILES`** — MIME types accepted by the file drop zone

To point Milo at a different backend, change only this file. `MiloChatBot.tsx` is unaware of transport details.

### Tool list

| Tool | Action |
|---|---|
| `list_hospitals` | List hospitals with filters |
| `get_hospital` | Get a single hospital by ID |
| `create_hospital` | Create a new hospital record |
| `update_hospital` | Update hospital fields |
| `deempanel_hospital` | Soft-delete (set status=deempanelled) |
| `list_contracts` | List contracts for a hospital |
| `add_contract` | Add a TPA contract |
| `update_contract` | Update contract fields |
| `list_expiring_contracts` | Contracts expiring within N days |
| `list_specialties` | List specialties for a hospital |
| `add_specialty` | Add a specialty |
| `get_audit_log` | View audit trail for a hospital |
| `bulk_update_hospitals` | Update multiple hospitals at once |
| `get_dashboard_stats` | Summary counts for the dashboard |

---

## Document OCR flow

1. User drops a PDF or image onto the chat input.
2. `MiloChatBot` posts the file to `POST /documents/parse`.
3. The backend OCRs it (EasyOCR → Tesseract fallback) and calls Groq with a forced `extract_hospital` tool to structure the text.
4. The structured fields are returned as JSON.
5. Milo renders a **confirmation card** in the chat with all extracted fields editable.
6. User clicks **Empanel** → `executeTool('create_hospital', fields)` fires.

---

## Autoplay behaviour

Milo opens automatically on the user's **first visit only**. The flag is stored in `localStorage['milo_seen']` and is set inside the `setTimeout` callback (not before it) to survive React StrictMode's double-invoke:

```ts
const id = window.setTimeout(() => {
  localStorage.setItem(SEEN_KEY, '1')  // flag set here, inside the timer
  openWidget()
}, 1100)
return () => clearTimeout(id)
```

To reset autoplay during development: `localStorage.removeItem('milo_seen')` in the browser console.

---

## SVG character (`MiloArt.tsx`)

Two exports:

- **`Milo`** — full body (body, cape, arms, head). Used in the bubble and intro stage. Props: `theme`, `shape`, `waving`, `idle`, `blink`, `waveKey`.
- **`MiloFace`** — head only. Used as the avatar on bot messages and in the collapsed chat header. Props: `theme`, `shape`, `blink`.

SVG gradient IDs use React's `useId()` hook to guarantee uniqueness when multiple instances render on the same page:

```tsx
const uid = 'm' + useId().replace(/:/g, '')
// used as: <linearGradient id={`mh-${uid}`} …>
```
