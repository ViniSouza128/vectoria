# Open issues

Bug log for issues surfaced during V-prompts (sign-off) or normal
development. Closed issues stay here with a `[closed]` prefix for
context — Git history is the audit trail.

## Format

```
### NNN — short title — YYYY-MM-DD
- **Severity**: blocker | major | minor | cosmetic
- **Where**: page / module
- **Repro** (≤ 3 lines):
  1. …
  2. …
  3. observed result
- **Expected**:
- **Hypothesis**:
- **Owner**: prompt id that should pick this up
```

## Severities

- **blocker** — pipeline can't complete; halts release. Routes to a
  `D` (debug) prompt before the next phase.
- **major** — feature degraded but workaround exists. Bundled into
  the next adjacent prompt.
- **minor** — UX rough edge. Scheduled for the polish phase (E22).
- **cosmetic** — typo / spacing. Optional.

## Open

### 001 — Guide round-trip through `.vmproj` unverified — 2026-05-11
- **Severity**: minor
- **Where**: Vector Editor + project save/load (`core::project`,
  `lib/vectorOps.ts addGuide`)
- **Repro** (manual, V03 SMOKE step "round-trip with vector edits"):
  1. In the Vector Editor, drop a horizontal guide via ruler drag.
  2. Commit to project, Save Project, close, reopen.
  3. Inspect: is the guide present?
- **Expected**: guide reappears at the same project-space coordinate.
- **Hypothesis**: guides ride on a `paper.Layer` named
  `__vectoria_guides__`; `exportSVG` serialises the layer as `<g>`,
  but `Path.guide = true` is a paper-runtime flag, **not** an SVG
  attribute. On re-import, the children come back as ordinary paths
  on the active layer with the guide flag stripped.
- **Owner**: Phase-6 polish or a follow-up E17.1. Fix shape: serialise
  `getGuides(scope)` to a JSON sidecar inside the `.vmproj` zip
  (`guides.json`), restore on load by replaying `addGuide`.

### 002 — Settings selected tab text invisible in dark mode (contrast 1.78) — 2026-05-11
- **Severity**: major (active selection state unreadable)
- **Where**: `src/pages/Settings/index.tsx` → `TabTrigger` component
- **Repro** (V05 in-browser audit):
  1. Settings → Appearance → Theme = Dark.
  2. Any tab is "selected" by default.
  3. Active tab paints background = `var(--vm-accent)` = `#4cc2ff`
     (light blue) but foreground = `var(--vm-text)` = near-white
     instead of `var(--vm-accent-fg)` = `#1a1a1a`. Contrast ratio
     1.78 — well below WCAG AA 4.5.
- **Expected**: active tab text uses `--vm-accent-fg` (the same
  near-black pair the sidebar uses for its accent surfaces).
- **Hypothesis**: `TabTrigger`'s `style={{ color: "var(--vm-text)" }}`
  inline style beats the Tailwind `data-[selected]:text-…` utility
  because inline styles outrank class selectors. Replace the inline
  `color` with the Tailwind class form, or branch the inline style
  on `[data-selected]`.
- **Owner**: D03 / Phase 6 polish follow-up.

### 003 — "Apply removals" red button has 2.79 contrast in dark mode — 2026-05-11
- **Severity**: minor (legible but trips AA for normal text)
- **Where**: `src/pages/RemoveBackground/index.tsx` — the danger
  red apply button.
- **Repro**: Remove Background page in dark mode. Background
  `rgb(255, 107, 94)` (danger red) vs foreground `rgb(255, 255, 255)`
  → ratio 2.79. Below AA 4.5 for normal text; sits right at
  AA-large (3.0) too.
- **Expected**: either darken the red (`--vm-danger`) or render
  the label in a darker shade.
- **Hypothesis**: `--vm-danger` is tuned for visual urgency in
  the icon set, not for body text. Bump to `#d12d20` or similar
  to clear AA.
- **Owner**: Phase 6 polish.

### 004 — Sidebar shortcut chips (`Ctrl+S`, `Ctrl+Shift+O`) trip AA — 2026-05-11
- **Severity**: cosmetic
- **Where**: `src/components/Layout/Sidebar.tsx` `ProjectButton`
  hint span — `var(--vm-text-faint)`.
- **Repro**: sidebar buttons. Foreground `rgb(141,141,141)` (dark)
  / `rgb(138,138,138)` (light), background near-surface. Ratios
  4.03 / 3.11 — below AA 4.5 for 10 px text.
- **Expected**: bump the hint colour by ~15 % toward `--vm-text-muted`,
  or move the chip into a chip background so the AA-large threshold
  applies.
- **Hypothesis**: these are intentionally low-emphasis labels but
  the small size pushes them into AA-normal territory. A single
  CSS variable bump fixes every instance app-wide.
- **Owner**: Phase 6 polish.

_No V02-tier issues filed in this V03 session._

The automated checks all pass (typecheck, full cargo test suite,
golden tests, release build, perf bench, pnpm build). The manual
smoke pass in [SMOKE.md](SMOKE.md) waits for a human; any failure
observed there should land here with a NNN id, severity, and repro.

## Closed

_(none yet)_
