# Handoff: Milo — floating care-companion chat widget

## Overview
Milo is a friendly robot mascot that lives in the bottom‑right corner of the site.
He waves to greet the visitor, then **morphs** — his blue "cape" collapses into a header
bar while he shrinks and docks into the top‑left of that bar as a mascot — and the panel
becomes a working **"How are you feeling today?" chat widget** (mood chips + free‑text,
with empathetic replies).

## About the design files
The file in this bundle — `milo-widget.reference.html` — is a **design reference built in
HTML** (React via CDN + inline Babel). It is a working prototype that shows the exact look,
motion, and behavior. **It is not meant to be shipped as‑is.** Your job is to **recreate this
widget inside this project's existing environment** (React/Next, Vue, Svelte, or plain
HTML/JS — whatever this repo already uses), following the repo's established patterns.

Open `milo-widget.reference.html` in a browser to see the finished behavior. It is the source
of truth for anything not spelled out below.

## Fidelity
**High‑fidelity.** Colors, type, spacing, motion, and copy are final. Recreate it faithfully,
then adapt to the repo's component/styling conventions.

---

## The character (Milo)
Milo is drawn as inline **SVG** (no image assets). A grey robot with:
- A head (one of three silhouettes — see Tweaks), glowing cyan eyes, a smile, and an antenna
  with a yellow tip.
- A torso with a chest plate and a glowing heart.
- Two arms; the **right arm waves**.
- A **blue cape with a yellow hem** behind the body.

Two SVG variants exist:
- **Full Milo** (body + cape + arms + head) — used big during the intro wave and shrunk as the
  header mascot.
- **MiloFace** (head only) — used inside the launcher bubble and as the avatar on each bot
  chat message.

Copy the SVG markup verbatim from the reference file (functions `Milo`, `MiloFace`,
`HeadGuts`). Don't redraw it.

---

## Screens / states (one panel, a small state machine)
State lives on the root `.milo-dock` element via `data-open` (0/1), `data-stage`
(`intro` | `chat`), and `data-morph` (`settle` | `corner` | `pop`). CSS keys off those attributes.

### 1. Launcher bubble  (`data-open="0"`)
- 72px circle, fixed bottom‑right (24px inset). Radial blue gradient, soft shadow.
- Contains **MiloFace** peeking out, a yellow notification dot (top‑right), an animated pulsing
  ring, and a speech‑bubble tooltip "Hi, I'm Milo! 👋".
- Click → opens the widget and plays the intro.

### 2. Intro / wave  (`data-open="1"`, `data-stage="intro"`)
- Panel (374 × 586, radius 28) opens by scaling up from the bubble's corner.
- The whole panel is filled with the blue "cape" surface (`.milo-cape-bg`, height 100%).
- **Full Milo** sits large and centered (container 210px wide at left 82 / top 64) and **waves**
  (right arm rocks, ~0.66s, 3 times).
- Big white greeting under him: "Hi, I'm Milo!" / "Your daily check‑in buddy".

### 3. Morph → Chat  (`data-stage="chat"`)
Triggered ~2.2s after intro starts. Purely CSS‑transition driven by the attribute flip:
- `.milo-cape-bg` height animates **100% → 132px** (collapses into a header bar). A yellow trim
  line fades in along its bottom edge (the cape hem).
- `.milo-avatar` animates from center (left 82 / top 64 / 210px) to the header
  (**left 18 / top 30 / 62px**) — Milo shrinks and rises into the bar as the mascot.
- The big greeting fades up and out; the header text block ("Milo" + a status line with a green
  dot "Here for your check‑in") and two header icon buttons (replay, close) fade in.
- `.milo-body` (white) fades/slides up and becomes interactive.
- Easing: `cubic-bezier(.66,0,.2,1)`, ~0.72s for the cape + avatar; body fades ~0.5s.

### 4. Chat (the working widget)
Inside `.milo-body`, top‑to‑bottom:
- **Message list** (`.milo-scroll`): bot bubbles (left, light grey `#eef5f8`, each with a small
  MiloFace avatar) and user bubbles (right, blue gradient, white text). A 3‑dot **typing
  indicator** shows before each bot reply. Auto‑scrolls to bottom (use `el.scrollTop =
  el.scrollHeight`, **never** `scrollIntoView`).
- **Quick check‑in mood chips** (`.milo-moods`): 4 buttons — 😄 Great / 🙂 Okay / 😐 Meh / 😔 Rough.
- **Input row** (`.milo-input`): rounded text field "Tell Milo how you're doing…" + circular blue
  send button (disabled when empty; Enter also sends).

Clicking the header mascot replays the wave. The replay icon button re‑plays the whole
intro→morph. The close (✕) button collapses the panel back to the bubble.

---

## Chat behavior (logic)
Replies are **rule‑based** (no backend in the prototype). Keep this logic, or swap the reply
function for a call to this project's own assistant/backend if one exists.

- **Greeting** (pushed ~2.95s after open, once chat is revealed):
  "Hi, I'm Milo! 👋 I'm your daily check‑in buddy. How are you feeling right now?"
- **Mood chip** → pushes the user's mood, then after ~0.8s a fixed empathetic reply per mood
  (see `MOOD_REPLY` in the reference).
- **Free text** → pushes the user message, shows typing ~0.85–1.35s, then a reply chosen by
  keyword matching (tired / stress / anxious / sad / angry / happy / thanks / help / greeting /
  default) — see `botReply()` in the reference.

Copy `MOODS`, `MOOD_REPLY`, and `botReply()` verbatim — they hold the exact copy.

---

## Tweaks (optional)
The reference includes an in‑prototype "Tweaks" panel used during design. **Do not ship the
Tweaks panel** — instead expose its four values as **props/config** on the widget so the site
can configure it:
- `shape`: `boxy` (default) | `round` | `domed` — Milo's head silhouette.
- `theme`: `ocean` (default) | `sunset` | `grape` | `mint` — accent/eye/cape‑hem color set
  (cape body stays `#218EB4` in all). Palettes in `MILO_THEMES`.
- `morph`: `settle` (default) | `corner` | `pop` — morph animation variant.
- `autoplay`: `true` (default) — auto‑open + greet ~1.1s after load. If `false`, stays a bubble
  until clicked.

(The current saved defaults from the design are: `shape: boxy`, `theme: ocean`, `morph: corner`,
`autoplay: true`.)

---

## Design tokens
**Brand**
- Blue (cape / primary): `#218EB4`  · deep: `#176B8C`
- Yellow (accent / cape hem): `#FFC93C`
- Ink: `#24323b`  · ink‑soft: `#5a6b75`

**Robot body greys**
- light `#E2E8EE` · mid `#B9C4CE` · dark `#8E9BA8` · outline `#6E7C8B` · plate `#33414F`

**Per‑theme accent (eye / glow / cape‑hem)** — see `MILO_THEMES`:
- ocean: eye `#5FE3FF`, hem `#FFC93C` · sunset: eye `#FFD23F`, hem `#FF8A3D`
- grape: eye `#C9A6FF`, hem `#C9A6FF` · mint: eye `#7CE0B0`, hem `#7CE0B0`

**Type** (Google Fonts)
- Headings / Milo name: **Baloo 2** (600–800)
- Body / chat: **Nunito** (400–800)

**Geometry**
- Panel 374 × 586, radius 28, fixed bottom‑right 24px (responsive: full‑width under 430px,
  `100vh − 28px` tall under 660px height).
- Bubble 72px circle. Header height 132px. Avatar: intro 210px @ (82,64) → chat 62px @ (18,30).
- Send button 46px circle. Mood chips: flex row, 15px radius. Message bubbles 16px radius.

**Motion**
- Morph (cape height + avatar position): `cubic-bezier(.66,0,.2,1)`, ~0.72s.
- Panel open: scale from corner, `cubic-bezier(.34,1.4,.5,1)`, ~0.46s.
- Wave: ~0.66s ease‑in‑out × 3. Body reveal: ~0.5s.
- Respect `prefers-reduced-motion: reduce` (the reference disables the looping idle/decorative
  animations under it — keep that).

---

## Integration requirements
- Mount once, globally, so the bubble is present on every page.
- **Scope all CSS** to the widget (class‑prefixed `milo-`/`twk-`, a shadow root, CSS modules, or
  the repo's styling system) so it can't leak into or be clobbered by the host site. The
  reference uses global classes — namespace them when porting.
- The widget must overlay the site at a high `z-index` and not shift page layout.
- Keep it keyboard‑accessible (Enter to send; buttons have `aria-label`s in the reference) and
  honor reduced motion.
- The greeting auto‑opens after ~1.1s when `autoplay` is on — confirm that's desired, or gate it
  (e.g., first visit only via `localStorage`).

## Files
- `milo-widget.reference.html` — the complete working prototype (open it to see exact behavior;
  copy SVG + copy strings + CSS from here).
