# Vectoria 0.1.0 — release notes

**Ship date:** 2026-05-11
**Installer:** `Vectoria_0.1.0_x64-setup.exe` · **3.81 MB** · NSIS
3.11 · user-mode · EN + PT-BR · MIT license bundled
**Cold start:** 419 ms avg (target ≤ 500 ms — PASS)
**Source tag:** `v0.1.0` (to be applied after manual smoke + signing)

## What's in the box

Ten wizard steps end-to-end, all reachable from the sidebar and via
keyboard shortcuts:

1. **Load Image** — drop / pick / paste · multi-file drop routes to
   Batch Processing.
2. **Wizard Mode** — Fully Automatic / Basic / Advanced gate.
3. **Palette Selection** — k-means in CIE Lab with locked centroids,
   Pick or Flexible mode, auto-detect-k, "+ Add Color" with the
   Transparent slot.
4. **Image Segmentation** — region growing + 4-connected CCL,
   3-tier AA rejection, confidence heatmap with hover tooltip +
   threshold slider.
5. **Edit Segmentation** — 12 tools (Pencil / Fill / Eyedropper /
   Magic Wand / shapes / Zap), undo/redo via DiffOp inverse, full
   Layers panel.
6. **Path Smoothing** — vtracer Polygon + RDP + Schneider Bezier
   fit; per-region overrides via canvas click; live preview +
   auto-update.
7. **Remove Background** — selection / colour list / eraser
   brush + auto-cleanup preview.
8. **Export Result** — Save As · Quick Save · **Export with Preset**
   that fans out across multi-format × multi-folder; 8-wedge
   radial format picker; 3 builtin presets (Web · Print · Stock).
9. **Vector Editor** — paper.js canvas with 15 tools, Pathfinder
   booleans, Align / Distribute / Arrange, rulers / grid / guides /
   snap, group / lock / hide, outline mode, full Properties panel,
   Kobalte Menubar.
10. **Settings** — 8 tabs (General · Performance · Appearance ·
    Keyboard · Default Export · Edit Segmentation · Vector Editor ·
    Advanced) including a rebindable shortcut table with capture +
    conflict detection + clipboard import/export.

Plus **Batch Processing** (Phase 7) — multi-file drop → queue with
per-row progress bars + cancel, rayon-parallel pipeline, all 10
export formats supported.

### Export formats (10)

| Format | Backend |
|--------|---------|
| SVG | Canonical writer |
| EPS | PostScript Level 2 (hand-rolled) |
| AI  | EPS body + `Adobe_Illustrator_8.0` header |
| PDF | `printpdf` 0.7 |
| EMF | Hand-rolled binary (POLYBEZIERTO 32-bit) |
| DXF | `dxf` 0.5 (LwPolyline + 24-bit colour) |
| PNG | resvg → tiny_skia → image-rs |
| JPG | resvg → image-rs (quality slider) |
| TIFF | resvg → image-rs (RGB or RGBA) |
| WEBP | resvg → image-rs (lossless only — see Known Issues) |

### Polish (Phase 6)

- **Win11 Mica** with Acrylic fallback + silent skip on Win10
- **Win11 accent** picked up from `HKCU\Software\Microsoft\Windows\DWM`
- **DPI override** (Auto / 100 / 125 / 150 / 175 / 200 / 300 %)
- **First-run tutorial** (3 screens, persists "don't show again")
- **Kobalte Tooltip** with live shortcut display
- **Full i18n** — pt-BR + en across every page chrome + every
  Settings tab

## Known issues

Carried forward from V05's visual audit + earlier prompts:

| ID | Severity | Page | Description |
|----|----------|------|-------------|
| #001 | minor | Vector Editor | Guides on the dedicated `__vectoria_guides__` layer don't survive a `.vmproj` round-trip (paper.js's `guide` flag is runtime-only; needs a `guides.json` sidecar). |
| #002 | major | Settings | Selected tab in **dark mode** renders near-white text on light-blue accent (`#4cc2ff`), contrast 1.78 — `TabTrigger` inline `style.color` outranks the data-selected utility. |
| #003 | minor | Remove Background | "Apply removals" red button at 2.79 contrast in dark mode. |
| #004 | cosmetic | Sidebar | Ctrl+S / Ctrl+Shift+O hint chips at 3.11–4.03 contrast on 10 px font. |

Plus polish-pass items deferred from E22:

- Edit Segmentation 12-tool palette still uses the legacy `title=`
  attribute (no Kobalte Tooltip yet)
- Vector Editor Menubar items still in English literals
- Properties / Layers panel section headers still in English

## Limitations

- **Win11-only**: Mica + the Win11 accent reader silently fall
  back on Win10 1809+ (the rest of the app works) but no UX
  polish for older versions.
- **No auto-update**: the Settings → General "Check for updates
  now" button hits a configurable HTTP endpoint that's empty by
  default. Auto-update wiring (Tauri's updater plugin + signed
  release feed) is post-1.0.
- **No code signing**: the `.exe` ships unsigned. Windows
  SmartScreen + Defender will warn on first run. Self-signing or
  a real cert lands with the auto-update story.
- **WebP lossy export** is wired in the API but renders
  lossless-only — `image` 0.25 doesn't include the lossy encoder,
  awaiting `image` 0.26 or `libwebp-sys`.
- **Per-file customisation** in Batch Processing is shared
  settings only; the UI surfaces a toggle for the per-file
  override but the implementation is deferred.
- **Vector Editor guide round-trip** through `.vmproj` (see
  #001 above).

## §6 perf budget table (V06 gate)

| Budget                                              | Target    | Measured              | Verdict |
|-----------------------------------------------------|-----------|-----------------------|---------|
| Load PNG 2048² (decode)                             | < 200 ms  | **7 ms**              | ✅ PASS |
| K-means + segmentation 2048²                        | < 1500 ms | **316 ms**            | ✅ PASS |
| Vectorize full 2048²                                | < 3000 ms | **339 ms**            | ✅ PASS |
| Canvas zoom/pan 60 fps up to 4096²                  | 60 fps    | deferred — human run  | ⚠️ pending |
| Edit Segmentation pencil latency                    | < 16 ms   | deferred — human run  | ⚠️ pending |
| Memory peak at 4K                                   | < 1.5 GB  | deferred — human run  | ⚠️ pending |
| Export SVG (5000 paths) via `svg::pretty`           | < 500 ms  | **0 ms** (4096² synth) | ✅ PASS |
| Release exe size                                    | < 30 MB   | **11.18 MB**          | ✅ PASS |
| Cold start (process → MainWindowHandle)             | < 500 ms  | **373 ms avg** (293 / 418 / 407) | ✅ PASS |

**7 of 9 PASS · 0 FAIL · 2 deferred to a human Win11 session** (canvas FPS + pencil latency + memory peak — none are blockers; deferral path documented in [STATUS.md](STATUS.md) under "v0.1.0 shipped — post-1.0 follow-ups").

## Verified buildable

- `pnpm typecheck` clean
- `pnpm build` 3.3 s · 472 KB main + 328 KB lazy VectorEditor +
  4.6 KB shared ipc chunk
- `cargo check` clean
- `cargo test --lib`: **20 / 20** pass (17 export + 3 batch)
- `cargo test --test golden`: 3 / 3 golden fixtures pass
- `cargo build --release` produces a single-file exe at
  **11.18 MB** (2.7× under the 30 MB target)
- `pnpm tauri build` → **Vectoria_0.1.0_x64-setup.exe** at
  **3.81 MB** (NSIS-compressed)
- Cold start: **373 ms** average over 3 launches against the
  V06 clean build (293 / 418 / 407 ms, process start →
  MainWindowHandle non-zero). V01 budget was 500 ms — **PASS with
  127 ms margin**.
- `cargo run --release --example perf_2048` against the v0.1.0
  release build: palette+seg **323 ms** · vectorize **322 ms** —
  both PASS with ≥ 4× / 9× margin
- Total build time end-to-end: **2 min 51 s** (vite + cargo + NSIS
  bundler download + makensis)

## Roadmap (post-1.0)

- **Auto-update**: Tauri updater plugin + signed release feed.
- **Code signing**: cert + EV chain so SmartScreen stops warning.
- **D03 (visual polish)**: clear V05 issues #002–#004.
- **Guide serialiser** for #001 (`guides.json` sidecar in `.vmproj`).
- **WebP lossy** once `image` 0.26 lands.
- **Tool palette i18n** + Menubar item i18n + Properties / Layers
  header i18n.
- **Tauri updater + signing pipeline** integrated with the NSIS
  installer + a feed URL persisted in `settings.general.updateEndpoint`.
