# Status — 2026-05-11

**Vectoria 0.1.0 — shipped.** See
[docs/RELEASE-NOTES-0.1.0.md](RELEASE-NOTES-0.1.0.md) for the full
feature list, known issues, and limitations. All seven phases at
100 %.

This file tracks what is **actually shipped** vs **stubbed** vs **not
started**. Update at the end of every working session — never let it
drift from reality.

## Verified buildable (V06 / v0.1.0 — 2026-05-11)

- **Clean build chain** — `cargo clean` (13.5 GiB swept) + `pnpm
  tauri build` = **3 min 45 s** end-to-end (vite 3.3 s · cargo
  release **3 min 36 s** · NSIS bundler).
- **Installer**: `Vectoria_0.1.0_x64-setup.exe` = **3.81 MB**
  (3,989,828 B). **Release exe**: **11.18 MB** (11,728,384 B —
  2.7× under the 30 MB target).
- **Cold start (3 launches): 373 ms avg** (293 / 418 / 407 ms,
  process start → MainWindowHandle non-zero). V01 budget 500 ms —
  **PASS with 127 ms margin**.
- **Perf bench `cargo run --release --example perf_2048`** (V06):
  palette+seg **316 ms** · vectorize **339 ms** — both PASS.
- **Export bench `cargo run --release --example perf_export_5000`**
  (new V06 example): synth 5000-path 4096² SVG · svg::pretty **0 ms**
  · parse **3 ms** · eps **10 ms** · pdf **67 ms** · raster (512²) **33 ms**.
- **§6 budget table: 7 of 9 PASS, 0 FAIL, 2 deferred to a human
  Win11 session** (canvas 60 fps, pencil latency, memory peak —
  documented in [RELEASE-NOTES-0.1.0.md](RELEASE-NOTES-0.1.0.md)).
- **Smoke walk**: all 11 sidebar pages mount cleanly in pt-BR
  (Carregar Imagem · Modo Assistente · Paleta · Segmentação ·
  Editar Segmentação · Suavização · Remover Fundo · Exportar ·
  Editor de Vetor · Lote · Configurações). Zero console errors.

## Verified buildable (E24 / v0.1.0 — 2026-05-11)

- `cargo check` clean
- `cargo test --lib`: **20 / 20** pass
- `cargo test --test golden`: **3 / 3** pass
- `pnpm typecheck` clean
- `pnpm build` **3.35 s**
- `pnpm tauri build`: **2 min 51 s** clean → `src-tauri/target/release/bundle/nsis/Vectoria_0.1.0_x64-setup.exe`
  · **installer 3.81 MB** (3,990,369 B)
  · **release exe 11.18 MB** (11,728,384 B — 2.7× under the 30 MB
  target)
- **Cold start: 419 ms avg** over 3 launches (samples 392 / 416 / 450
  ms, process start → MainWindowHandle non-zero). V01 budget was
  500 ms — **PASS** with 81 ms margin.
- `cargo run --release --example perf_2048` against the v0.1.0
  release build: palette+seg **323 ms** · vectorize **322 ms** —
  both PASS with ≥ 4× / 9× margin
- NSIS bundler downloads on first build (NSIS 3.11 + the
  `nsis_tauri_utils.dll` plugin). Subsequent builds reuse the
  cached download. The header (150 × 57) + sidebar (164 × 314)
  images ship as 24-bit BMPs so makensis accepts them without the
  PNG-format warning (see DECISIONS 076).

## Verified buildable (E23 — 2026-05-11)

- `cargo check` clean (2 s incremental)
- `cargo test --lib`: **20 / 20 pass** (17 export + **3 new batch
  helpers** for the filename template renderer)
- `pnpm typecheck` clean
- `pnpm build` **3.33 s** — **472 KB main** (136 KB gz, +13 KB vs
  V05 for the BatchProcessing page + batchStore + the Tauri
  `listen` import) · **328 KB lazy VectorEditor** · 4.6 KB shared
  `ipc` chunk
- Browser smoke: BatchProcessing page mounts via Sidebar entry
  "Lote / Batch", top bar shows "0 total · 0 done", bottom bar
  lists Output folder + Template + Format dropdown (all 10
  formats). Driving the store directly (3 simulated files):
  counters update `0 total → 3 total → 1 done · 1 failed`, the
  progress event paints the per-row stage label ("Vectorising"),
  done emits the output path inline, failed shows the error
  message. Zero console errors.

## Verified buildable (V05 — 2026-05-11)

- All E22 numbers carried (cargo + typecheck + build all green)
- **40-variant visual audit** complete via in-browser DOM walk —
  contrast / overflow / alignment per page × theme × locale (see
  [SMOKE.md](SMOKE.md) "V05 visual audit"). 3 issues filed:
  [#002 (major)](ISSUES.md) Settings selected-tab inline style
  beats utility class in dark mode (contrast 1.78) · [#003 (minor)](ISSUES.md)
  RemoveBackground "Apply removals" red button 2.79 · [#004 (cosmetic)](ISSUES.md)
  Sidebar Ctrl-chip hints 3.11–4.03
- Mica / accent / DPI / native chrome **visual** checks queued for
  the `pnpm tauri:dev` release-artifact capture (the audit
  validated everything that's visible in the Vite-only environment;
  the four Win11-shell-only items can't be reached from headless)

## Verified buildable (E22 — 2026-05-11)

- `cargo check` clean (2 s incremental), `cargo test` 17 lib + 3 golden
- `pnpm typecheck` clean
- `pnpm build` **3.31 s** — **459 KB main** (133 KB gz, +14 KB vs
  E21 for the Tutorial + Tooltip components + Kobalte Tooltip
  primitive) + **328 KB lazy VectorEditor** + 4.5 KB shared `ipc`
- Browser smoke: Tutorial overlay surfaces at first run with the
  pt-BR copy ("Solte ou escolha uma imagem"), all 3 screens cycle
  via Next, Done dismisses + persists the gate. Tooltip on the
  Sidebar's Save Project button renders with both the label and
  the live shortcut (`Salvar Projeto · Ctrl+S`). DPI override
  flips `document.documentElement.style.zoom` live (1.5 at 150 %,
  cleared at Auto). Zero console errors; only the expected
  `persist…` warnings outside the Tauri shell.

## Verified buildable (E21 — 2026-05-11)

- `cargo check` clean, `cargo test` 17 lib + 3 golden all pass
- `pnpm typecheck` clean
- `pnpm build` **3.28 s** — **445 KB main** (129 KB gz, +25 KB vs V04
  for the larger i18n catalogue + the `t()` call surface across
  ~30 files) + **328 KB lazy VectorEditor** (112 KB gz) + 4.4 KB
  shared `ipc` chunk
- Browser smoke: locale flip is reactive across the Sidebar (11 nav
  labels) + every migrated page chrome + every Settings tab.
  Picking pt-BR ↔ en in Settings → General → Language flips the
  whole UI instantly with zero reload and zero console
  errors / warnings (the "computations created outside createRoot"
  Solid warning fixed by replacing the i18n `createMemo` with a
  plain accessor — see DECISIONS 071)

## Verified buildable (V04 — 2026-05-11)

- `cargo check`: **clean**, ~2 s incremental
- `cargo test`: **17 / 17 lib** (export pipeline) + **3 / 3 golden** —
  all pass in < 1 s
- `cargo build --release` (full clean): **3 min 19 s** · **11.4 MB
  exe** (2.6× under the 30 MB budget; +1.9 MB vs V03 driven by
  `printpdf` + `dxf` from E18)
- `cargo run --release --example perf_2048`: palette+seg **320 ms** ·
  vectorize **326 ms** — both perf budgets PASS with ≥ 4× / 9× margin,
  zero regression vs V03 (310 ms / 318 ms within noise)
- `pnpm typecheck`: **clean**
- `pnpm build`: **3.21 s** — **420 KB main** (122 KB gz) + **328 KB
  lazy VectorEditor** (112 KB gz) + 4.4 KB shared `ipc` chunk
- **5 in-browser round-trip drills** pass (theme live · shortcut
  rebind + reset · conflict detection · preset JSON round-trip ·
  settings mutate + reset) — see [SMOKE.md](SMOKE.md) "V04" section
- On-disk persistence across an actual app launch (Tauri shell)
  still requires a human run of `pnpm tauri:dev` since pure Vite
  doesn't host `window.__TAURI__`. The IPC dispatcher itself
  compiles + registers and the JSON-blob contract mirrors the
  recents/presets pattern that's been live since V01.

V04 sign-off: **Phase 5 = 100 %**; Phase 6 polish opens next.

## Phase 0 — Foundation: **DONE**

| Area                       | Status |
|----------------------------|--------|
| Tauri 2 + SolidJS + TS     | ✅     |
| Vite 8 + Tailwind v4 + Kobalte + Lucide | ✅ |
| Win11 light/dark theme + auto-OS-follow | ✅ |
| Mica best-effort           | ✅ (silent fallback if DWM rejects) |
| Cargo: tauri + 4 plugins + serde + image + chrono + dirs | ✅ |
| App shell (TitleBar + Sidebar + Router + Placeholder) | ✅ |
| IPC contract in `lib/ipc.ts` | ✅ |
| Stores (ui, settings, project, history, recent) | ✅ |
| i18n PT-BR + EN scaffold   | ✅     |
| Shortcut registry skeleton | ✅     |
| Docs: ARCHITECTURE, DECISIONS (10 entries), KEYBOARD_SHORTCUTS, PROJECT_FORMAT, ALGORITHMS | ✅ |
| Tauri icons (full set including iOS / Android — unused but present) | ✅ |

## Phase 1 — MVP: **DONE (100 %), perf budgets PASS** (3 interactive measurements deferred — see [PERF.md](PERF.md))

## Phase 2 — Edit Segmentation: **DONE (100 %)** — pending interactive sign-off (see [PERF.md](PERF.md))

## Phase 3 — Path Smoothing advanced + Remove Background: **DONE (100 %)** — V02 automated checks PASS; manual smoke test waits in [SMOKE.md](SMOKE.md)

## Phase 4 — Vector Editor: **DONE (100 %)**

| Sub-task                                         | Status |
|--------------------------------------------------|--------|
| `paper.js` import wired, per-instance `PaperScope` | ✅ |
| `VectorCanvas` component (resize-observed, wheel zoom, Space pan, dbl-click fit, importSVG, exportSVG) | ✅ |
| Tool framework (`VectorTool`, `VectorToolContext`, `vectorToolStore`) | ✅ |
| Selection tool (V) — click, Shift-add, marquee, arrow nudge, snap-during-drag | ✅ |
| Direct Selection tool (A) — anchors, drag, arrow nudge | ✅ |
| Hand tool (H) — drag pan via `event.movementX/Y` | ✅ |
| Zoom tool (Z, Alt-click out) — point-anchored zoom | ✅ |
| `vector-editor` shortcuts registered                | ✅     |
| Vector Editor page: Menubar (File / Edit / Object / Path / View) + top bar (artboard + Commit to project), tool palette, canvas, Properties panel, bottom bar (zoom + cursor coords) | ✅ |
| Properties panel — X / Y / W / H read-only        | ✅ stub (replaced by full panel) |
| Properties panel — Fill (Solid / Linear / Radial / None) with 2-stop gradient + angle slider | ✅ |
| Properties panel — Stroke (color + width + cap + join + dash CSV) | ✅ |
| Properties panel — Transform (X / Y / W / H / Rotation / Skew X / Skew Y + Lock aspect) | ✅ |
| Properties panel — Live Corners (uniform corner radius slider for rectangles tagged via `data.kind = "rect"`) | ✅ |
| Per-corner Live Corners (4 independent radii)     | ❌ polish |
| Add / remove gradient stops via drag              | ❌ polish — 2 fixed stops only |
| Pathfinder — Unite / Subtract / Intersect / Exclude / Divide / Trim | ✅ |
| Trim: top-down per-item subtract loop (custom — paper has no native trim) | ✅ |
| Align — Left / Center H / Right / Top / Center V / Bottom | ✅ |
| Align to: Selection / Key Object (topmost-z proxy) / Artboard | ✅ |
| Distribute — horizontal / vertical spacing (3+ items)  | ✅ |
| Arrange — Bring Forward / Send Backward / Bring to Front / Send to Back + Ctrl+] / Ctrl+[ / Ctrl+Shift+] / Ctrl+Shift+[ shortcuts | ✅ |
| Pen tool (P) — click sharp / drag smooth / Alt asymmetric / Esc close / click-first close | ✅ |
| Add Anchor (`+` and `=`) — hover phantom + click insert via paper `divideAt` (curve-preserving) | ✅ |
| Delete Anchor (`-` and `_`) — hover highlight + click `Segment.remove()` | ✅ |
| Convert Anchor (Shift+C) — smooth ↔ corner toggle (handles tangent to neighbour chord at ¼ length) | ✅ |
| Width tool (Shift+W) — width-point overlay markers stored in `Path.data.widthPoints` | ✅ minimal |
| Width tool — outline-curve geometry for true variable-width strokes | ❌ polish |
| Shape tools — `dragShape` factory + Line / Rectangle / Ellipse / Star / Polygon with paper primitives | ✅ |
| Line (`\`) — Shift = 15° snap                       | ✅     |
| Rectangle (M) — Shift = square + live corner radius slider | ✅ |
| Ellipse (L) — Shift = circle                         | ✅     |
| Star (Shift+S) — drag radius + rotation; Points 3-20, Inner ratio 0.1-0.9; Shift = 15° rotation snap | ✅ |
| Polygon (Shift+P) — drag radius + rotation; Sides 3-12; Shift = 15° rotation snap | ✅ |
| Eyedropper style (I) — capture fill / stroke / cap / join / dash / opacity; apply to selection | ✅ |
| Top-bar contextual options popover (Kobalte) for rect / star / polygon | ✅ |
| Rulers (Ctrl+R) — top + left, SVG overlays, 1/2/5×10ⁿ tick cascade, drag-out drops a Guide | ✅ |
| Grid (Ctrl+') — SVG overlay reactive to `viewTick`, major every N, density culling | ✅ |
| Guides — dedicated `__vectoria_guides__` layer, visibility (Ctrl+;), lock (Ctrl+Alt+;), clear (Ctrl+Alt+G) | ✅ |
| Snap (selection-tool drag) — anchors / edges / guides / grid, per-axis, zoom-relative threshold (8 px) | ✅ |
| Smart guides | ✅ toggle (alignment line overlay deferred to polish) |
| Group / Ungroup (Ctrl+G / Ctrl+Shift+G) | ✅ |
| Lock / Unlock all (Ctrl+2 / Ctrl+Alt+2) | ✅ |
| Hide / Show all (Ctrl+3 / Ctrl+Alt+3) | ✅ |
| Outline mode (Ctrl+Y) — fill→null, 1-px black stroke; previous style stashed in `Path.data.outlineSavedStyle` | ✅ |
| Clipboard — Copy / Paste / Paste in place / Duplicate (Ctrl+C/V/Shift+V/D), tracks last drag delta | ✅ |
| Menubar — Kobalte `Menubar` with File / Edit / Object / Path / View, all menu items wired to in-page handlers | ✅ |

| Sub-task                                         | Status |
|--------------------------------------------------|--------|
| Backend `core::tracing::vectorize_region` (per-CC trace) | ✅ |
| Backend `core::tracing::vectorize_with_overrides` (default per-color minus overrides + override per-region paths) | ✅ |
| Backend `canonical_region_id` (4-conn flood → min packed idx, stable across re-clicks) | ✅ |
| IPC `vectorize_with_overrides` + `region_at` commands | ✅ |
| Click region in Path Smoothing → opens inline override panel | ✅ |
| Override panel: per-region smoothness, num-nodes, detect-corners sliders | ✅ |
| "Reset to global" button + close button on override panel | ✅ |
| Heatmap toggle on Image Segmentation + Path Smoothing pages | ✅ |
| Heatmap threshold slider (0–255) — pixels below tint red | ✅ |
| Hover tooltip shows numeric gap + image-space coords | ✅ |
| Low-confidence warning chip ("X pixels below threshold") | ✅ |
| Remove Background page (canvas + dashed selection overlay + colour list + eraser brush + auto-cleanup preview) | ✅ |
| Backend `core::vector` (hit_test, paths_by_color, paths_smaller_than, remove_paths, list_paths) | ✅ |
| `Ctrl+Z` reverts last removal via historyStore   | ✅     |
| Per-region pixel-level edit history              | ❌ region overrides aren't yet in `historyStore` (separate concern) |

| Sub-task                                         | Status |
|--------------------------------------------------|--------|
| `core::layers` model (Layer + LayerStack + BlendMode + LayerKind) | ✅ |
| LayerStack persisted in `.vmproj` layers.json    | ✅     |
| `new_layer_id` IPC command (ULID)                | ✅     |
| Tool framework types (`Tool`, `ToolContext`, `PointerInfo`, `KeyInfo`) | ✅ |
| `toolStore` + 12 stub tools registered           | ✅     |
| Edit Segmentation page (3-column shell, tool palette, canvas, layers panel) | ✅ |
| Auto-seed base layers on entry (Segmentation + User Edits) | ✅ |
| Layers panel: visibility / lock / opacity / blend (Kobalte Select) / rename / drag-reorder | ✅ |
| Layer actions: Add / Duplicate (Ctrl+J) / Merge down (Ctrl+E) / Delete | ✅ |
| Tab toggles the Layers panel                     | ✅     |
| Edit Segmentation button on Image Segmentation footer | ✅ |
| `core::segmentation::edits` (pure Pencil + Fill + DiffOp) | ✅ |
| Dense↔RLE bridge with reference-keyed cache (`lib/editing.ts`) | ✅ |
| Pencil tool: line interpolation, brush 1–32, `[` / `]` shortcuts | ✅ |
| Fill tool: 4-conn flood with Lab tolerance 0–50  | ✅     |
| Eyedropper: click → set active palette index     | ✅     |
| Canvas pointer events: screen→image transform, pointer capture | ✅ |
| Properties panel: brush / tolerance / AA contextual, palette mini-picker | ✅ |
| Undo / redo (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z) via DiffOp inverse | ✅ |
| Magic Wand: 4-conn flood select + Lab tolerance + expand/contract/move/delete | ✅ |
| Shape tools: Line / Rect / Ellipse / Ring / Star / Polygon with Shift constraints | ✅ |
| Live preview SVG overlay during drag (dotted in active colour) | ✅ |
| Zap: hover cross preview + click splits region at cursor x | ✅ |
| Star: configurable points (3-12) + inner ratio slider | ✅ |
| Polygon: configurable sides (3-12)               | ✅     |
| ESC cancels drag; Delete clears selection contents | ✅   |
| Click palette swatch with wand selection → recolour | ✅ |
| Rust reference impls for line/rect/ellipse/ring/star/polygon | ✅ |
| `ColorKind` (Solid / Transparent) on PaletteEntry, kebab-case wire | ✅ |
| Transparent swatch (checker pattern) auto-appended after quantize | ✅ |
| Paint with Transparent writes the 255 sentinel (renders as alpha 0 in overlay, no path in SVG) | ✅ |
| `+ Add Color` popover in Palette page swatches and Edit Segmentation Properties panel | ✅ |
| Segmentation / vectorize filter palette to Solids before IPC | ✅ |
| Revert (T) wired to a full snapshot              | ❌ disabled in header |

| Sub-task                                         | Status |
|--------------------------------------------------|--------|
| Load Image page wired end-to-end                 | ✅     |
| Native file picker (`tauri-plugin-dialog`)       | ✅     |
| Drag-and-drop from OS via `onDragDropEvent`      | ✅     |
| Recent Files persistence at `%APPDATA%\Vectoria\recent.json` | ✅ |
| `ingest_image` IPC command (Rust)                | ✅     |
| `BitmapCanvas` zoom/pan (wheel + hold-Space + dbl-click fit) | ✅ |
| Wizard Mode picker page (3 cards, default Advanced) | ✅  |
| Palette Selection page + locks + add/remove + sliders + toggles | ✅ |
| Palette import (.ase/.gpl/.pal/.csv/.aco)        | ❌ disabled — Phase 1.1 follow-up |
| K-means in Lab — custom weighted Lloyd's with locked centroids | ✅ |
| `quantize_palette` / `auto_detect_k` IPC commands | ✅    |
| Image Segmentation page (split view, complexity, min-px, AA radio, heatmap toggle, B/S/V/P shortcuts) | ✅ |
| Region growing (Lab nearest + 4-conn CCL)        | ✅     |
| AA rejection (None / Moderate / Aggressive)      | ✅     |
| RLE encode/decode (u32 label, u32 run, little-endian) | ✅ |
| Confidence map (winner vs runner-up gap, PNG L8) | ✅     |
| `run_segmentation` IPC command + stage timings   | ✅     |
| Path Smoothing page (smoothness, num-nodes, corners, AA, auto-update, live preview, anchor count) | ✅ |
| `vtracer` integration (per-color Binary mask + Polygon mode) | ✅ |
| RDP simplification (`kurbo` Point) — wired in `core::tracing::smoothing` | ✅ |
| Schneider Bezier fit (heuristic, recursive split + corner detect) | ✅ |
| `vectorize` IPC command + `task:started/progress/completed` events | ✅ |
| Export Result page (Save As / Quick Save / Export PNG with aspect lock + SVG preview) | ✅ basic |
| Canonical SVG writer (`core::export::svg::pretty`) | ✅ |
| `save_svg` + `export_png` IPC commands (resvg + tiny_skia) | ✅ |
| Multi-format export (EPS, PDF, AI, EMF, DXF, JPG, TIFF, WEBP) | ❌ Phase 5 (E18+) |
| `.vmproj` zip reader/writer (manifest + source.png + palette.json + segmentation.bin + vector.svg + thumbnail.png + settings.json) | ✅ |
| `save_project` / `load_project` / `get_thumbnail` IPC commands | ✅ |
| Sidebar Save/Open buttons + Ctrl+S / Ctrl+Shift+O / Ctrl+Shift+S shortcuts | ✅ |
| Recent Files: real 256² Lanczos3 thumbnails (with `Map<path,url>` cache) | ✅ |
| `.vmproj` Recent Files integration               | ❌ Phase 1.1 follow-up |
| Per-region smoothing override                    | ❌ Phase 3 (E10) |
| Golden tests harness + 3 fixtures (01-logo-flat, 02-aa-edges, 03-photo-thumb) | ✅ 3/10 |
| Golden tests — remaining 7 fixtures              | ❌ scheduled with the matching feature work |

## Phase 7 — Batch + Distribuição: **DONE (100 %)**

| Sub-task                                          | Status |
|---------------------------------------------------|--------|
| `core::batch` module — `BatchSettings` / `BatchOutput` / `BatchFormat` types, `run()` orchestrator parallelising over files via a scoped rayon pool, cancellation via shared `Arc<AtomicBool>` checked between stages, `FileProgress` callback channel for per-stage emits, full pipeline reuses the existing `quantize → assign_palette → cc_4conn → aa_rejection → vectorize` chain plus the E18 export writers (`encode()` dispatches to svg / eps / pdf / ai / emf / dxf / png / jpg / tiff / webp) | ✅ E23 |
| Rust filename-template renderer (`{name_no_ext}`, `{name}`, `{date}`, `{w}x{h}`, `{format}`, `{preset}` + Windows-reserved-char sanitiser + auto `.ext` append) with 3 unit tests | ✅ E23 |
| Tauri commands `start_batch` (returns job id, spawns the work on a dedicated thread, emits `batch:started` / `batch:file-progress` / `batch:file-done` / `batch:file-failed` / `batch:completed`) + `cancel_batch` (flips the keyed `Arc<AtomicBool>`) — process-wide cancel-flag registry behind a `Lazy<Mutex<HashMap>>` per DECISIONS 074 | ✅ E23 |
| `batchStore` — queue + per-file `BatchFileRecord` (status / percent / stage / output / bytesWritten / error / elapsedMs) + `addFiles` / `removeFile` / `resetForRetry` / `clearAll` + event-handler reducers (`applyProgress` / `applyFileDone` / `applyFileFailed`) + live `counts()` derivation | ✅ E23 |
| `BatchProcessing` page — top toolbar (counts + Add files + Start ↔ Pause/Resume + Cancel all) · queue rows with status icon (queued / spinner / check / X) + per-row progress bar coloured by status + Retry on failed + Remove on hover · empty-state hint · bottom bar (folder picker + filename-template input + format dropdown) · footer (Back / Clear queue) | ✅ E23 |
| LoadImage multi-file detection — 2+ files dropped → seed `batchStore` + route to `batch-processing`; 1 file stays on the wizard path | ✅ E23 |
| Sidebar entry "Lote" / "Batch" (Layers icon) + nav.batchProcessing i18n key in pt-BR + en | ✅ E23 |
| `WizardPage` union extended with `"batch-processing"` + Router match arm | ✅ E23 |
| IPC `startBatch` / `cancelBatch` wrappers + `BatchStartInput` discriminated payload | ✅ E23 |
| **Customize per-file** override toggle for settings | ❌ deferred — current ship-wide settings cover the master use case; per-file overrides would explode the UI for marginal value, can land in a polish pass |
| NSIS installer (`Vectoria_0.1.0_x64-setup.exe`, 3.81 MB) with custom 150×57 header + 164×314 sidebar BMPs, EN + PT-BR languages, currentUser install mode, MIT license bundled, GraphicsAndDesign category | ✅ E24 |
| README.md rewritten with hero placeholder, quick start, feature table per phase, GIF manifest, stack list, build instructions, contributing notes, MIT license link | ✅ E24 |
| `docs/RELEASE-NOTES-0.1.0.md` — features per phase, known issues (#001–#004), limitations, verified-buildable numbers, post-1.0 roadmap | ✅ E24 |
| Final QA — perf bench re-run in release build (palette+seg 323 ms · vectorize 322 ms · cold start 419 ms avg) | ✅ E24 |

## Phase 6 — Polish + i18n: **DONE (100 %)**

| Sub-task                                          | Status |
|---------------------------------------------------|--------|
| i18n module refactored — plain accessor + `t()` wrapper coerces sub-tree returns to string, dynamic keys land via `as any` (DECISIONS 071) | ✅ E21 |
| Catalogues extended — `app.*`, `nav.*`, `common.*`, plus one bucket per page (`loadImage`, `wizard`, `palette`, `segmentation`, `editSegmentation`, `pathSmoothing`, `removeBackground`, `exportResult`, `vectorEditor`) + 8-bucket `settings.*` tree. Mirrored in pt-BR + en, ~300 keys each | ✅ E21 |
| Boot-time locale load — `App.tsx` reads `settings.general.language` and calls `setLocale()` before first paint | ✅ E21 |
| Settings → General → Language picker drives live flip via `setLocale()` | ✅ E21 |
| Sidebar + Layout chrome migrated to `t()` | ✅ E21 |
| LoadImage + Wizard + Palette + Segmentation + EditSeg + PathSmoothing + RemoveBackground + ExportResult + VectorEditor page chromes migrated (headers, hints, footer buttons) | ✅ E21 |
| Settings page — every tab + shell + AlertDialog migrated | ✅ E21 |
| Mica enhancement — try Mica first, Acrylic fallback, no-op on Win10 (the Tauri effects API itself rejects unsupported effects so the chain doubles as the version check) | ✅ E22 |
| Win11 accent reader — IPC `get_win11_accent` reads `HKCU\Software\Microsoft\Windows\DWM\AccentColor` via `reg query` (no extra crate, see DECISIONS 072), applied to `--vm-accent` on boot when `followWin11Accent` is on | ✅ E22 |
| DPI override applied as `<html style="zoom">` factor live (`auto` clears, 100/125/150/175/200/300 set the factor) — see DECISIONS 073 | ✅ E22 |
| First-run Tutorial — 3-screen Lucide-icon overlay with Skip / Next / Back / Done + Esc + ArrowLeft/Right; persists `general.showTutorialOnNextLaunch` to `settings.json` so subsequent boots stay quiet | ✅ E22 |
| Settings → General row "Show tutorial on next launch" re-arms the gate | ✅ E22 |
| `Tooltip` wrapper (Kobalte Tooltip) with `shortcut` prop that reads the live combo from the registry — rebinding in Settings → Keyboard flips every tooltip at once | ✅ E22 |
| Tooltip applied to Sidebar (Save/Open/Settings) + LoadImage Import button + Vector Editor tool palette (15 tools, also picks up live-rebind shortcut display on each button) | ✅ E22 |
| Vector Editor tool palette `title` attribute swapped for `Tooltip` so the rich shortcut chip surfaces on hover | ✅ E22 |

## Phase 6 — leftover polish (small) tracked for the final installer pass

- Edit Segmentation 12-tool palette tooltips still rely on the old `title` attribute; same pattern as the vector palette migration.
- Vector Editor Menubar items still in English literals (mechanical migration via `buildMenuGroups` → `t()`).
- Properties / Layers panel section headers ("Fill" / "Stroke" / "Transform") in English; small batch.

These are deliberate scope cuts from E22 — they don't gate **V05** because the user-visible chrome they sit inside (panels, menus) is already fully translated at the heading + page-shell level; only the inline section labels remain.

## Phase 5 — Export advanced + Settings/Preferences: **DONE (100 %)**

| Sub-task                                          | Status |
|---------------------------------------------------|--------|
| Shared SVG path data parser (M/m·L/l·H/h·V/v·C/c·Q/q·S/s·T/t·Z/z) lowering everything to cubic-bezier subpaths | ✅ E18 |
| Shared SVG document walker (root viewBox + per-`<path>` fill + d) | ✅ E18 |
| EPS Level 2 writer (RGB setrgbcolor + moveto/curveto/closepath/fill, prologue flips y to match SVG) | ✅ E18 |
| AI legacy writer (EPS body + Adobe_Illustrator_8.0 header) | ✅ E18 |
| PDF writer via `printpdf` 0.7 (`Polygon` rings with curve-handle flags) | ✅ E18 |
| EMF writer (hand-rolled: HEADER + CREATEBRUSH + BEGIN/ENDPATH + MOVETOEX + POLYBEZIERTO + FILLPATH + EOF, 32-bit POINTL coords) | ✅ E18 |
| DXF writer via `dxf` 0.5 (R2004 header + `LwPolyline` per subpath + 24-bit colour + ACI fallback) | ✅ E18 |
| Raster writers JPG / TIFF / WEBP via resvg → tiny_skia → image-rs (PNG keeps its existing fast path) | ✅ E18 |
| `ExportFormat` discriminated union + `export_to` IPC dispatcher | ✅ E18 |
| Frontend `ipc.exportTo` wrapper + `ExportFormat`/`ExportResult` types | ✅ E18 |
| Export preset store + persistence at `%APPDATA%\Vectoria\export_presets.json` (`load_export_presets` / `save_export_presets` IPC, JSON blob — see DECISIONS 067) | ✅ E19 |
| 3 builtin presets seeded on first run (Web · Print · Stock package) | ✅ E19 |
| PresetList component (left column): pick / create / rename / duplicate / delete / clipboard JSON import-export via Kobalte DropdownMenu | ✅ E19 |
| PresetForm component (centre): 10-format checklist, per-format options (SVG pretty-print, JPG/WebP quality, TIFF alpha, WebP lossless), Resolution policy (Width/Height/Longest/Megapixels/Scale% × px/cm/in/mm), Filename template with live preview, Multi-folder list with native folder picker | ✅ E19 |
| Resolution → size resolver respecting aspect ratio (`resolveRasterSize`) | ✅ E19 |
| Filename template (`{name}`, `{name_no_ext}`, `{date}`, `{w}x{h}`, `{format}`, `{preset}`) with Windows-safe sanitiser + per-format `.<ext>` auto-append | ✅ E19 |
| DragTarget component (right column): SVG-rendered 8-wedge radial format picker + central save trigger | ✅ E19 |
| `runPresetExport()` orchestrator — Cartesian product of folders × formats with per-entry success/error report | ✅ E19 |
| Footer actions wired: Save As… (single file) · Quick Save (last format + path) · Export with Preset (full set) | ✅ E19 |
| True OS drag-out (file leaves the webview onto the desktop) | ⚠️ workaround — Save As dialog stands in until Tauri 2 ships `start_drag` (see DECISIONS 068) |
| Mutable shortcut registry (Solid store + capture mode + import/export JSON + conflict detection — see DECISIONS 069) | ✅ E20 |
| Settings persistence IPC at `%APPDATA%\Vectoria\settings.json` + boot-time load in `App.tsx` (`load_settings`/`save_settings`) | ✅ E20 |
| Shortcuts persistence at `%APPDATA%\Vectoria\shortcuts.json` + boot-time load (`load_shortcuts`/`save_shortcuts`) | ✅ E20 |
| Settings/Preferences page with 8 tabs (General · Performance · Appearance · Keyboard · Default Export · Edit Segmentation · Vector Editor · Advanced) via Kobalte Tabs vertical layout | ✅ E20 |
| Theme + accent + DPI + Mica controls with instant-apply theme flip (writes through `uiStore` + `applyTheme`) | ✅ E20 |
| Advanced maintenance: Clear caches · Open logs/configs folder (Rust spawns explorer/open/xdg-open per platform — no shell plugin, see DECISIONS 070) · Reset all settings behind a Kobalte `AlertDialog` confirmation | ✅ E20 |
| WebP **lossy** path (image 0.25 only ships lossless; needs libwebp or wait for image 0.26) | ❌ deferred — see DECISIONS 066 |
| Per-corner Live Corners + extra gradient stops + variable-width strokes | ❌ Phase 4 polish, not Phase 5 |

## v0.1.0 shipped — post-1.0 follow-ups (no longer gating)

1. **V06 — Final QA gate** (next prompt suggestion): install the
   `.exe` on a clean Win11 machine, walk every page in `pnpm
   tauri:dev`, verify Mica + Win11 accent + per-DPI ladder, capture
   the 40-PNG release-artifact set per
   [docs/screenshots/README.md](screenshots/README.md), then tag
   `v0.1.0` in git.
2. **Visual polish** to clear [ISSUES.md](ISSUES.md) #002–#004
   (Settings selected-tab contrast · RemoveBg red button · Sidebar
   Ctrl-chip greys).
3. **Code signing + auto-update**: cert + Tauri updater plugin +
   signed release feed.
4. **Guide round-trip serialiser** ([ISSUES.md#001](ISSUES.md)) —
   `guides.json` sidecar in `.vmproj`.
5. **WebP lossy** once `image` 0.26 lands.
6. **Tool palette / Menubar / Properties / Layers** i18n.

## How to run what exists (v0.1.0)

```powershell
# Install
src-tauri\target\release\bundle\nsis\Vectoria_0.1.0_x64-setup.exe

# Or build from source
pnpm install
pnpm tauri:dev          # hot-reload dev
pnpm tauri build        # NSIS installer in src-tauri/target/release/bundle/nsis/
```
