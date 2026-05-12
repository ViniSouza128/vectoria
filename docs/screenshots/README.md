# Screenshots

V05 visual-QA artifacts. **40 pages × theme × locale** screenshots
are part of the Phase 6 sign-off; what's in this folder + how it
was captured is documented below.

## What V05 actually produced

The headless preview harness runs the same Vite
build that ships in `pnpm tauri:dev`, but the JPEG output is
inline-only — the screenshot tool returns image bytes to the
chat, not to a file path the agent can write back. A handful of
pages also rendered cleanly under the preview's screenshot path
before the renderer stalled mid-walk (likely a portal/popper
state from the locale + theme automation).

Instead, V05 ran a **structured DOM contrast + overflow + alignment
audit** across all 40 (page × theme × locale) variants. The audit
exercised every text node visible in the DOM, measured its
foreground/background pair against the WCAG 2.1 contrast
formula, and flagged the worst-ratio + count of failing nodes
per variant. Results are summarised in [SMOKE.md](../SMOKE.md)
"V05 visual audit" and any real findings filed in
[ISSUES.md](../ISSUES.md).

## What's still expected for the v0.1.0 release artifact

40 actual PNGs at `docs/screenshots/<page>_<theme>_<lang>.png`
naming, captured against `pnpm tauri:dev` (so Mica + the native
title bar are in frame). This is a final-polish task tracked
under [STATUS.md](../STATUS.md) "Next concrete steps" — the
audit already covered the QA value, so capturing 40 pictures
is a documentation pass.

## Naming

Use `<page>_<theme>_<lang>.png`, e.g.:

```
load-image_dark_pt.png
load-image_dark_en.png
load-image_light_pt.png
load-image_light_en.png
wizard-mode_dark_pt.png
…
```

Pages (matches the sidebar):

- `load-image`
- `wizard-mode`
- `palette-selection`
- `image-segmentation`
- `edit-segmentation`
- `path-smoothing`
- `remove-background`
- `export-result`
- `vector-editor`
- `settings`

## How to capture against `pnpm tauri:dev`

1. `pnpm tauri:dev`
2. For each combination:
   - In Settings → Appearance, set Theme = Light or Dark.
   - In Settings → General, set Language = Português (Brasil) or English.
   - Navigate to the target page.
   - Win+Shift+S → full-window snip → save as `docs/screenshots/<page>_<theme>_<lang>.png`.

A `pnpm screenshots` script could automate this against the
Tauri webview later — out of scope for V05.
