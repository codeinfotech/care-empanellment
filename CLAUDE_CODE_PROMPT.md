# Paste this into Claude Code

First, drop the `design_handoff_milo_widget/` folder into the root of your repo. Then paste
the prompt below.

---

Add a floating "Milo" care‑companion chat widget to this project.

The folder `design_handoff_milo_widget/` contains the spec and a working reference:
- `design_handoff_milo_widget/README.md` — full design spec, tokens, behavior, and copy.
- `design_handoff_milo_widget/milo-widget.reference.html` — a finished HTML/React prototype.
  Open/read it: it's the source of truth for the SVG character, the exact copy strings, the CSS,
  and the morph animation. **Do not ship it as‑is** — recreate it in THIS project's stack.

Requirements:
1. Detect and follow this repo's existing setup (framework, styling system, file layout,
   linting). Build the widget the way components are normally built here.
2. Recreate it faithfully to the README and reference: the launcher bubble → wave → "cape
   collapses into a header bar while Milo shrinks and docks into it" morph → working chat
   (mood chips 😄🙂😐😔 + free‑text with the typing indicator and the rule‑based replies).
   Copy the inline SVG (`Milo`, `MiloFace`, `HeadGuts`), the copy strings (`MOODS`,
   `MOOD_REPLY`, `botReply`), and the CSS straight from the reference.
3. **Scope all CSS** to the widget (namespaced classes / CSS module / shadow DOM — match the
   repo) so nothing leaks into or gets clobbered by the existing site. Overlay at a high
   z‑index; do not shift page layout.
4. Mount it once, globally, so the bubble shows on every page. Load the Baloo 2 + Nunito Google
   fonts only if they aren't already available, and scope them so they don't change site type.
5. Expose these as props/config (don't ship the prototype's Tweaks panel):
   `shape` (boxy|round|domed, default boxy), `theme` (ocean|sunset|grape|mint, default ocean),
   `morph` (settle|corner|pop, default corner), `autoplay` (default true).
6. Keep it accessible (Enter to send, aria‑labels, focus states) and honor
   `prefers-reduced-motion`. Use `el.scrollTop = el.scrollHeight` for chat auto‑scroll — never
   `scrollIntoView`.
7. Leave `botReply()` as the rule‑based replies for now, but isolate it behind one function so I
   can later point it at our own assistant/backend.

Before coding: read the README and the reference file, tell me which stack/styling approach
you'll use and where you'll put the files, then implement it.
