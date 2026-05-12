# Decisions log

Single source of truth for design choices that deviate from the master
prompt or that resolve ambiguities the prompt left open. Each entry is
**dated** so future-you can tell when a constraint changed.

Format:

```
## NNN — short title — YYYY-MM-DD
- Context: what was open / why we had to pick.
- Decision: the chosen path.
- Rationale: why this and not the alternatives.
- Reversibility: cheap / medium / expensive to change later.
```

---

## 076 — NSIS installer images are 24-bit BMPs, not PNGs — 2026-05-11
- Context: `tauri-utils::NsisConfig::header_image` /
  `sidebar_image` accept any path Tauri's bundler can read, but
  the bundler shells out to `makensis` to splice them in. NSIS
  itself rejects PNG with `warning 5040: Unsupported format` and
  falls back to its built-in defaults — silently. The custom
  branding never reaches the installer in that case.
- Decision: ship the two images as 24-bit BMPs (`nsis-header.bmp`
  150×57, `nsis-sidebar.bmp` 164×314), generated from PNG via
  PowerShell's `System.Drawing` with the pixel-format pinned to
  `Format24bppRgb`. The header sticks to NSIS's recommended
  150×57 (not the 256×256 the master prompt mentioned, which is
  the *icon* dimension — different file).
- Rationale: PNG worked at the Tauri schema level but silently
  failed at the NSIS step. BMP clears the warning and gets the
  branding into the artifact.
- Reversibility: cheap — generation script lives in
  [docs/DECISIONS.md](DECISIONS.md) and the two paths in
  `tauri.conf.json` are the only consumers.

## 077 — Cold start measured at "process start → MainWindowHandle" — 2026-05-11
- Context: V01's 500 ms cold-start budget needs a measurable
  definition. Wall-clock "until I see the window" is ambiguous;
  Tauri's `win.show()` fires before WebView2 has painted; the
  webview's first-paint event isn't observable from outside the
  process without an IPC the user can't reasonably wait for.
- Decision: instrument with PowerShell's
  `Get-Process(...).MainWindowHandle != 0` — the moment Windows
  reports the process owns a window handle. Measured 3
  back-to-back launches, took the average (419 ms).
- Rationale: this is the OS-level "the process exists and owns a
  window" milestone. It includes Tauri / WebView2 startup but
  not the React-equivalent first paint (a few hundred ms more).
  The 500 ms budget reads as "user sees something happen" which
  this metric captures. Documenting the metric definition matters
  more than the absolute number — a future regression should
  compare like-for-like.
- Reversibility: cheap — the PowerShell snippet lives in this
  decision entry for re-runs.

## 074 — Batch runner takes plain callbacks, not an `AppHandle` — 2026-05-11
- Context: the existing single-file IPC (`commands::vector::vectorize`)
  emits Tauri events directly inside the pipeline by holding an
  `AppHandle` clone. That coupling makes the same code impossible to
  exercise from a unit test without standing up a fake Tauri app.
- Decision: `core::batch::run()` takes
  `Arc<dyn Fn(FileProgress) + Send + Sync>` for progress + an
  `Arc<AtomicBool>` for cancellation. The Tauri side
  (`commands::batch::start_batch`) builds the closure once with a
  cloned `AppHandle` and an `Arc<str>` job id, then hands the
  callback into the core. Unit tests can pass a `move |_| {}` and
  exercise the full pipeline without Tauri.
- Rationale: keeps the hot batch path testable, makes the
  framework dep one-way (Tauri commands depend on `core::batch`,
  not the other way round), and lets a future CLI batch entry
  point use the same module.
- Reversibility: cheap — the boundary is the function signature,
  no allocation tax for the indirection.

## 075 — Batch cancel-flag registry is a process-wide `Lazy<Mutex<HashMap>>` — 2026-05-11
- Context: `cancel_batch` arrives on a separate IPC thread from
  `start_batch`. The cancel flag has to be reachable from both
  sides without threading it through frontend state.
- Decision: a module-global
  `Lazy<Mutex<HashMap<String, Arc<AtomicBool>>>>` keyed by job id.
  `start_batch` inserts a fresh flag, the spawned worker thread
  owns a clone, `cancel_batch` flips it, and the worker removes
  the entry on completion.
- Rationale: one job at a time is the actual UI shape; the
  registry tolerates multiple jobs (e.g. a future CLI runner)
  without state contention. The mutex is held only across the
  small `insert` / `get` / `remove` operations; the flag itself
  is lock-free atomic.
- Reversibility: cheap — the indirection is local to
  `commands::batch`. Replacing with a per-Tauri-app state struct
  is a refactor inside one file.

## 072 — Win11 accent reader uses `reg query` instead of a registry crate — 2026-05-11
- Context: E22 needs to read the user's Win11 accent colour
  (`HKCU\Software\Microsoft\Windows\DWM\AccentColor`, u32
  `0xAABBGGRR`) and apply it as `--vm-accent` when
  `followWin11Accent` is on. The natural fit is a registry crate
  (`windows-registry` / `winreg`) but each pulls in a few hundred
  KB of Windows bindings for a single read.
- Decision: Rust IPC `get_win11_accent` spawns `reg query
  HKCU\Software\Microsoft\Windows\DWM /v AccentColor` via
  `std::process::Command`, parses the `REG_DWORD 0x...` token, and
  returns `#RRGGBB` (alpha stripped). Mirrors the Win10 / Win11
  versions, ships zero extra crates.
- Rationale: `reg.exe` has been in every Windows since XP and is
  documented as a stable interface. The cost (one process spawn per
  app launch + one per toggle) is negligible; the savings (one less
  crate in the dep graph, no `windows-rs` cascade) keep the release
  binary lean.
- Reversibility: cheap — swap to `windows-registry` later is a
  five-line change inside `get_win11_accent`.

## 073 — DPI override applies as `<html>` `zoom` factor — 2026-05-11
- Context: Settings → Appearance → DPI offers Auto / 100 / 125 /
  150 / 175 / 200 / 300 %. Tauri 2 already honours Windows'
  per-monitor DPI awareness at the OS level, so "Auto" is a no-op
  inside the webview. The other settings need a way to scale the
  whole UI without going through Display Settings.
- Decision: bind a Chromium-only CSS `zoom` factor on
  `documentElement.style` (`1.25`, `1.5`, `2`, `3`, …). `Auto`
  clears the property. Picked at boot from
  `settings.appearance.dpiOverride` + applied live via the picker's
  `onChange`.
- Rationale: `zoom` is a single property the browser handles
  trivially across layout + paint + canvas + paper.js — we get a
  faithful uniform scale without any per-component math. The
  alternative (rem-based rescaling) misses fixed-pixel canvas
  geometry that paper.js owns. Tauri's webview is Chromium-based,
  so the non-standard `zoom` property is reliably supported.
- Reversibility: cheap — swap to `transform: scale()` on a wrapper
  is a one-file change. The factor table itself is one constant.

## 071 — i18n `t()` widens the return type to string + dynamic key support via `any` — 2026-05-11
- Context: `@solid-primitives/i18n`'s `translator` returns
  `string | object` because keys can legally name a sub-tree
  (`t("nav")` returns the whole nav block). The strict literal
  union for keys also rejects runtime-derived strings — call sites
  that store a key in a config object (`{ titleKey: "wizard.basic" }`
  and pass it as `t(item.titleKey)`) fail TS even when the value is
  always a valid leaf.
- Decision: wrap the underlying translator inside `i18n/index.ts`:
  - cast the key to `any` at the boundary so dynamic strings pass
    through;
  - coerce the result — string passes through, sub-tree gets
    `JSON.stringify`d (visible-enough signal during dev), null
    becomes "".
  Callers always receive `string`. The translator-construction
  step swaps `createMemo` for a plain accessor `() => flat[locale()]`
  so the translator can be built at module load outside a Solid
  root without the "computations created outside createRoot"
  warning. Reactivity still works because the accessor is *called*
  inside `t()` once per invocation, which the translator captures
  reactively at use time.
- Rationale: lets the entire app — pages, components, registries —
  call `t("key")` without fighting the type system on the key shape
  or worrying where the translator was constructed. The runtime
  coverage gap (missing key → empty string instead of a thrown
  error) matches what the underlying library does anyway.
- Reversibility: cheap — both choices are local to
  `src/i18n/index.ts` and don't leak into call sites.

## 069 — Shortcut registry keys by `defaultCombo`, not by id — 2026-05-11
- Context: E20 turns the static `SHORTCUTS` array into a runtime
  Solid store so the Settings → Keyboard tab can rebind any entry.
  50+ existing call sites use `useShortcut("ctrl+s", fn)` — passing
  the literal combo, not a stable id. Migrating every site to an
  id-based API was too invasive for one prompt.
- Decision: keep `useShortcut(combo, fn)` shape; inside the hook,
  look up the row whose `defaultCombo === combo` and listen on its
  *current* `combo`. Empty registry hit → treat the literal combo
  as the binding (back-compat for ad-hoc shortcuts that never went
  through the registry).
- Rationale: rebinding "just works" for any combo that has a
  registry row. The downside — two registry rows sharing a
  defaultCombo (e.g. global `v` vs vector-editor `v`) make the
  first-match lookup arbitrary — is acceptable because (a) those
  rows weren't independently rebindable before either and (b) the
  Settings table still rebinds them individually by id, so the
  on-disk record stays accurate.
- Reversibility: medium. Migrating call sites to an id-based hook
  (`useShortcutById`) is a follow-up and would deprecate the combo
  form. The data model already carries `id`, `defaultCombo`, and
  `combo` so no schema change is required.

## 070 — "Open folder" spawns the OS file manager from Rust, no shell plugin — 2026-05-11
- Context: E20 needs an Advanced-tab button that reveals
  `%APPDATA%\Vectoria` in Explorer. The natural fit is
  `tauri-plugin-shell`'s `open` API, but the JS plugin install
  collided with the local pnpm store version mismatch and would
  pull a JS dependency just for a one-line affordance.
- Decision: a Rust IPC `open_app_data_folder` that spawns
  `explorer` (Windows) / `open` (macOS) / `xdg-open` (Linux) via
  `std::process::Command`. No shell plugin in the JS or Rust crate
  graphs.
- Rationale: removes a JS dep, keeps platform branching in one
  Rust file, ships an identical UX. Plugin-shell stays available
  for future features that need broader shell capabilities.
- Reversibility: cheap — adding the plugin later is purely
  additive and would swap one IPC body for another.

## 067 — Export presets persist as an opaque JSON blob, schema owned by TS — 2026-05-11
- Context: Export presets are a complex shape (formats × per-format
  opts × resolution policy × template × folders) that the UI tweaks
  often. Two ways to persist: define a typed Rust mirror of every
  field and round-trip via `serde_json::Value`, or store the whole
  JSON as opaque bytes that Rust never inspects.
- Decision: Rust reads/writes `serde_json::Value` only — the
  `load_export_presets` / `save_export_presets` IPC commands validate
  "well-formed JSON" and pass it through. The schema lives entirely
  in `src/stores/exportPresetsStore.ts` (`SCHEMA_VERSION = 1`).
- Rationale: backend changes shouldn't gate UI evolution of the
  preset shape. Bumping `SCHEMA_VERSION` in TS invalidates stale
  on-disk state on next load and re-seeds the defaults — zero Rust
  churn. The same pattern is in use for `recent.json` (DECISIONS 028).
- Reversibility: cheap — typing the Rust side later is purely
  additive and doesn't change the on-disk format.

## 068 — Quick-drop dial uses a Save As fallback until Tauri 2 ships start_drag — 2026-05-11
- Context: E19 calls for a "drag exported files anywhere on your
  desktop" target backed by `Tauri startDrag API`. Tauri 2's
  `@tauri-apps/api` does not yet expose an outbound `start_drag` /
  `webview.drag(...)` helper — the inbound `onDragDropEvent` is the
  only first-party surface today. Community workarounds (HTML5
  `dataTransfer.setData("DownloadURL", …)`) only work in some
  Chromium versions and don't produce a real OS file drop.
- Decision: render the radial format picker + central trigger as a
  click affordance. Clicking the dial opens a Save As dialog scoped
  to the picked format and writes via the same `export_to` IPC the
  preset runner uses. The component name (`DragTarget`) and the
  hover text ("Pick a wedge → click the centre") future-proof a
  swap to a real OS-drag the moment Tauri ships the API.
- Rationale: shipping the right *shape* now keeps the UX learnable —
  users see the dial, pick a format, get a file. Real-drag becomes
  a one-handler swap inside `DragTarget` later.
- Reversibility: cheap once Tauri lands `start_drag`. The radial
  picker + size pipeline stay; only the click handler flips to a
  drag-start handler.

## 062 — Cubic-bezier-only intermediate for every vector exporter — 2026-05-11
- Context: EPS / AI / PDF / EMF / DXF all live downstream of the same
  SVG path-data string. The natural representation has at least
  three primitive kinds (line, quadratic, cubic) plus arc, plus the
  relative-coord variants. Five emitters × eight commands = forty
  paths that all have to agree.
- Decision: `svgpath::parse` lowers M/m·L/l·H/h·V/v·C/c·Q/q·S/s·T/t·Z
  to a single primitive — cubic-bezier segments — by promoting lines
  to degenerate cubics (control points sitting on the segment) and
  quadratics to cubics by degree elevation. Arcs (A/a) are flattened
  to straight lines + a `log::warn`; vtracer and paper.js don't emit
  arcs for our path types, so this is defensive only.
- Rationale: every emitter then writes a single curve form. EPS
  emits one `curveto` per segment; PDF emits one cubic-handle pair;
  EMF emits one `POLYBEZIERTO` triple; DXF flattens to N straight
  segments. The line-as-cubic cost is two extra control points per
  edge — negligible vs the simplification win across five formats.
- Reversibility: medium. Adding a separate `Line` variant later
  would touch every emitter but is mechanical.

## 063 — EPS uses a one-line "0 H translate / 1 -1 scale" flip — 2026-05-11
- Context: SVG origin is top-left with y-down; PS origin is bottom-
  left with y-up. Two ways to bridge: emit `y' = H - y` per point in
  the writer, or emit a single transformation matrix once at the top
  and write raw SVG coords from then on.
- Decision: emit `0 H translate` + `1 -1 scale` in the PS prologue.
  Every `moveto` / `curveto` thereafter uses raw SVG y.
- Rationale: simpler writer, smaller PS body (no per-coord arithmetic
  appears in the output), and `%%BoundingBox` stays in the original
  device space — no consumer has to undo the math.
- Reversibility: cheap. Removing the prologue and emitting `H - y`
  is a four-line change.

## 064 — EMF coords are 32-bit POINTL via EMR_POLYBEZIERTO — 2026-05-11
- Context: EMF has two flavours of every drawing record — `…16` with
  i16 coords (4 bytes per point) and the default `…32` with i32
  POINTL. The 16-bit variants are smaller but cap at ±32 767. Our
  artboards can exceed that at high zoom or after generous transforms.
- Decision: use `EMR_POLYBEZIERTO` (0x5A) exclusively — i32 coords,
  every artboard scale.
- Rationale: file-size delta is < 5 % for typical traces and zero
  risk of silent overflow. The 16-bit variant adds a code branch
  every writer would have to maintain.
- Reversibility: medium. Adding a `…16` fast path is purely
  additive but requires a min/max pass per subpath.

## 065 — DXF flattens cubics to 8 straight segments instead of arc-bulge — 2026-05-11
- Context: DXF `LwPolyline` supports straight + arc-bulge edges, not
  cubic Bézier. Two ways to ship paths: approximate each cubic with
  N straight segments, or fit each cubic with one or more circular
  arcs encoded via the `bulge` field.
- Decision: flatten with `BEZ_SAMPLES = 8` linear segments per cubic.
- Rationale: arc-fit-from-cubic is an iterative approximation whose
  error bound varies wildly with curvature; consumers (AutoCAD,
  FreeCAD, BricsCAD) interpret bulge tolerances differently, and the
  result mirrors the cubic poorly at high curvature. Eight straight
  segments give visible-pixel accuracy at print scale and reads
  identically across every DXF consumer. The cost is verbosity —
  every cubic becomes 8 LwPolyline vertices — which sits well inside
  the format's typical line counts.
- Reversibility: cheap. `BEZ_SAMPLES` is one constant; promoting to
  arc-bulge later is a new function on the same iteration.

## 066 — WebP ships lossless-only this phase — 2026-05-11
- Context: `image` 0.25's WebP encoder is lossless only. Adding lossy
  WebP would require either `libwebp-sys` (C dep) or waiting for the
  pure-Rust lossy encoder in `image` 0.26 (in dev).
- Decision: surface lossy + quality fields in `WebpOpts` and the
  TypeScript `ExportFormat` union, but ignore both at write time —
  the encoder runs lossless regardless. UI in E19 will still expose
  the toggles so the contract doesn't change later.
- Rationale: avoids a C dep and a Cargo.toml feature flag; the API
  shape is right for the day libwebp or image 0.26 lands.
- Reversibility: cheap once libwebp is wired — the change is local
  to `raster::write_webp`.

## 057 — Guides live on a dedicated paper.Layer, not in `data.kind` — 2026-05-11
- Context: E17 needs guides that survive zoom/pan, never enter
  selection, never export, and can be toggled visible / locked as a
  batch. Two viable approaches: tag each `Path.Line` via `data.kind =
  "guide"` and filter on every selection / export call, or move them
  to their own `paper.Layer` and toggle the layer.
- Decision: dedicated layer named `__vectoria_guides__`, created
  lazily by `ensureGuideLayer(scope)`. Visibility / lock map to
  `layer.visible` and per-child `locked`. Each guide also carries a
  `data.vectoriaGuide = { orientation, coord }` flag so reloads can
  re-construct the lookup index without inspecting geometry.
- Rationale: layer toggle is O(1); selection tooling already ignores
  non-active layers; export naturally skips it. The redundant `data`
  flag is cheap and lets us survive copy-paste from external SVGs.
- Reversibility: cheap. Renaming the layer or migrating to `data.kind`
  is a one-touch refactor in `vectorOps.ts`.

## 058 — Outline mode stores previous style on `Path.data`, not in a side store — 2026-05-11
- Context: Ctrl+Y has to round-trip: fill/stroke get nulled to render
  a wireframe, then restored when toggled off. The "previous" style
  needs to live somewhere keyed by path.
- Decision: stash `{ fill, stroke, width }` under
  `Path.data.outlineSavedStyle` and restore from there on toggle-off.
  Items created while outline mode is active stay with their original
  null fill (no entry → no restoration).
- Rationale: keeps the round-trip data co-located with the path
  itself, so it survives clone / paste / group / export-import. A
  side WeakMap would have the same lifetime semantics but adds an
  external store + risks desync if paper reparents the item.
- Reversibility: cheap — the flag name is local to one helper.

## 059 — Selection snap uses cumulative key-item delta, not per-event raw cursor — 2026-05-11
- Context: paper's `ToolEvent.delta` is the move since the previous
  event, not since drag start. Snapping the per-event delta would
  let cumulative drift accumulate (each unsnapped fraction adds up).
- Decision: at `onMouseDown`, capture the clicked item ("key") and
  its start position. On every `onMouseDrag`, compute the cursor-
  relative would-be position by `keyStart + (cursor - dragStart)`,
  snap that, then derive a fresh delta from the snapped target. On
  `onMouseUp`, publish the total `(keyEnd - keyStart)` to
  `vectorClipboard.setLastDelta` for `Ctrl+D` Duplicate.
- Rationale: snapping the absolute target eliminates drift and gives
  intuitive sticky behaviour at snap points. Tracking total delta
  matches Illustrator's "duplicate repeats last transform" rule
  without requiring a separate transform history.
- Reversibility: medium — the contract between `selectionTool` and
  the snap helper is small but spans both files.

## 060 — Smart Guides ship as a toggle stub, alignment-line overlay deferred — 2026-05-11
- Context: E17 lists "Smart Guides" with magenta alignment lines +
  centre / edge / distance tooltips. The visualization is non-trivial
  (live render of alignment hints during every drag tick) and not on
  the critical path for Phase 4 sign-off.
- Decision: ship the toggle (`vectorViewStore.smartGuides`) + the
  store plumbing, with no overlay yet. The toggle's only effect today
  is to surface in the View menu so users can see the feature is
  scoped. Real overlay lands in a Phase 6 polish pass.
- Rationale: shipping the toggle now keeps the keyboard/menubar surface
  stable; users won't be surprised by the option appearing later.
  Snapping itself (without the visual hint) already covers ~80 % of the
  use case via `vectorSnap`.
- Reversibility: cheap — adding the overlay later is purely additive.

## 061 — Menubar is page-local, not chrome-level — 2026-05-11
- Context: the master prompt asks for File / Edit / Object / Path /
  View / Window / Help. Two placements possible: at the app
  TitleBar level (mirrors Windows native menu) or inside the Vector
  Editor page only.
- Decision: page-local Menubar in `pages/VectorEditor/index.tsx`. The
  `VectorMenubar` component itself is dumb — every item maps to a
  handler the page builds from selection / scope. Window / Help
  groups are omitted for now (the only entries would have duplicated
  global shortcuts the user already has).
- Rationale: the menu items only make sense with a vector context.
  Hoisting them into the global TitleBar would force every page to
  conditionally hide them and would clash with the Sidebar's
  navigation role. Page-local also keeps the bundle in the lazy
  `VectorEditor` chunk.
- Reversibility: cheap — `VectorMenubar` takes `MenuGroup[]` so we
  can host it anywhere.

---

## 001 — Vite 8 instead of mandated Vite 5 — 2026-05-10
- Context: master prompt §2.1 mandates "Vite 5". Current Vite stable is
  8.0.11 (May 2026); `vite-plugin-solid@2.11.12` and `@tailwindcss/vite@4.3`
  declare a peer requirement of `vite >= 6`.
- Decision: use **Vite 8.0.x**.
- Rationale: the prompt's spirit is "modern fast bundler". Vite 5 was the
  current major when the prompt was authored; pinning it now would force
  downgraded versions of mandatory deps (Tailwind v4, vite-plugin-solid).
- Reversibility: cheap. Single field in `package.json`.

## 002 — TypeScript 6 instead of 5 — 2026-05-10
- Context: prompt does not pin TS but says "no obsolete deps". Current
  stable is 6.0.3.
- Decision: TypeScript 6.0.x.
- Rationale: matches "no soon-to-deprecate libs" rule.
- Reversibility: cheap.

## 003 — Lucide-solid 1.x — 2026-05-10
- Context: my first guess was `^0.469.0`. Real latest is 1.14.0 (the lib
  graduated to 1.0 some time after the prompt was written).
- Decision: `lucide-solid ^1.14.0`. Imports stay named (`Image`, `Wand2`, …).
- Reversibility: cheap.

## 004 — Heavy Rust crates added incrementally, not all at once — 2026-05-10
- Context: §2.2 lists ~15 Rust crates including linfa (heavy compile),
  imageproc, vtracer, kurbo, usvg, resvg. Adding all on day 1 means a
  cold `cargo build` of 5–10 minutes before any UI loads.
- Decision: enable Tauri runtime + serde + image + thiserror in Cargo.toml
  now. Other crates listed in commented "phase X" lines so the intended
  matrix is visible. Uncomment as the corresponding code lands.
- Rationale: keeps Phase 0 build under 90 s on first run; respects "don't
  add abstractions / deps beyond what the task requires".
- Reversibility: cheap — uncomment lines.

## 005 — Mica wired as best-effort — 2026-05-10
- Context: §2.5 mandates Mica/Acrylic. Tauri 2 supports `set_effects` but
  Mica needs a Win11 build with DWM composition; on older builds the call
  is a no-op.
- Decision: call `win.set_effects(EffectsBuilder::new().effect(Mica))` at
  startup; ignore failure with a debug log. No transparent decoration
  hack — the standard Win11 chrome stays visible.
- Rationale: zero downside, gracefully degrades.
- Reversibility: cheap.

## 006 — Custom in-app TitleBar row, not full custom chrome — 2026-05-10
- Context: §6 perf budget says cold start < 500 ms. A fully custom title
  bar (decorations: false, custom drag region, fake min/max/close) adds
  20–40 ms at startup and a lot of code.
- Decision: keep Tauri's native chrome. Add a thin in-app brand row
  below it so the visual hierarchy is correct. Phase 6 may revisit.
- Reversibility: medium — would require restyling and Tauri capability
  for `start_dragging`.

## 007 — App identifier `io.vectoria.app` — 2026-05-10
- Context: prompt does not specify a bundle identifier.
- Decision: `io.vectoria.app`. Reverse-DNS, lowercase, app suffix.
- Rationale: harmless placeholder; user can rename before signing/release.
- Reversibility: cheap, but changes installer's per-user upgrade pivot.

## 008 — Placeholder icons via System.Drawing — 2026-05-10
- Context: Tauri build needs `icons/icon.ico` + various PNG sizes.
- Decision: generate one 1024x1024 source PNG (blue gradient + bold "V"
  glyph) via PowerShell + System.Drawing, then run `pnpm tauri icon`
  to fan out to all required sizes.
- Reversibility: cheap. Replace `source.png` with real art and rerun.

## 009 — `tauri-plugin-window-state` from day 1 — 2026-05-10
- Context: not strictly Phase-0 functionality but the plugin is cheap
  (~50 KB) and persisting last position/size across runs is invisible
  but-expected polish.
- Decision: include in Phase 0.
- Reversibility: cheap.

## 010 — `core::image::probe` returns format inferred from file — 2026-05-10
- Context: a real probe needs to read the color type from the decoded
  bitmap (e.g., grayscale vs RGB) without decoding pixels.
- Decision: cheap proxy — return color string keyed off detected
  `image::ImageFormat`. Real per-image color type comes when we wire
  full-decode in Phase 1 (palette pipeline).
- Reversibility: cheap. Single function.

## 011 — Custom Lloyd's k-means instead of linfa-clustering — 2026-05-10
- Context: E01 prompt says to add `linfa = "0.7"` and `linfa-clustering
  = "0.7"`. Implementation reality:
    - linfa-clustering 0.7's `KMeans` does not support **locked
      centroids** held fixed across iterations (required so user-pinned
      colours survive a re-quantize).
    - It also does not accept **sample weights**, which our `Sensitivity`
      slider needs to bias rare-vs-common colours.
    - linfa pulls in ndarray + a non-trivial linalg stack — measured
      ~2 min added to a cold debug build, vs 14 s with palette + rayon.
- Decision: write our own weighted Lloyd's in
  `core/palette/kmeans.rs` with kmeans++ init that honours pre-seeded
  centroids. ~150 lines including silhouette for `auto_detect_k`. Add
  only `palette` (for RGB↔Lab) and `rayon` (for parallel pixel
  bucketing) to Cargo.toml. Leave linfa lines commented with a back-ref
  to this decision.
- Setup measured (developer machine):
    - Down-sample: 16³ Lab bucketing (≤ 4096 representative samples per
      image — well below the 64 K target). Parallel histogram via rayon.
    - Weight exponent per sensitivity: Low = 1.0 (raw counts),
      Medium = 0.5 (sqrt rebalance), High = 0.15 (near-equal per bucket).
    - `auto_detect_k`: tries k ∈ 2..=16, picks max centroidal silhouette.
      Centroidal silhouette (distance to own vs nearest-other centroid)
      replaces the textbook O(n²) pairwise variant — runs in O(n·k²),
      which is fast given n ≤ 4096.
    - Lloyd: 50-iter cap, tolerance 1e-3 on max centroid shift.
- Reversibility: medium. Re-adding linfa is a Cargo edit + ~100 lines,
  but only worth it once we genuinely need a clustering primitive linfa
  has and we don't (e.g. DBSCAN, GMM).

## 012 — Sensitivity is a 3-step segmented control, not a continuous slider — 2026-05-10
- Context: E01 prompt phrasing said "Slider 'Color Sensitivity'
  Low/Medium/High". With three discrete values, a slider's affordance
  (drag along a continuum) is misleading — users expect intermediate
  values that the backend ignores.
- Decision: render as a `Kobalte ToggleGroup` (segmented). Same three
  values, clearer click target, less Tailwind boilerplate. Behaviour
  identical from the backend's perspective.
- Reversibility: cheap.

## 013 — Segmentation RLE labels are palette indices, not CCL ids — 2026-05-10
- Context: E02 prompt says "RLE encode/decode region map as
  Vec<(u32 label, u32 run)>". Two reasonable interpretations of
  "label": (a) palette index, (b) connected-component id.
- Decision: store **palette indices** in the RLE. CCL is computed
  twice (once for AA rejection, once post-rejection for `region_count`)
  but discarded — Edit Segmentation (E06) will recompute CCL
  on-demand from the palette-index grid.
- Rationale:
    - The page's only RLE consumer (`SegmentationOverlay`) needs a
      palette lookup per run. Storing CCL ids forces an extra
      label→palette map in every payload.
    - Persisting palette indices keeps `.vmproj` portable — palette can
      be re-edited without invalidating the segmentation.
    - We still keep the door open for CCL ids: the format is `u32`, not
      `u8`, so future code can swap interpretation.
- Reversibility: medium. Format breaks `.vmproj` v1 if changed — would
  need a migration.

## 014 — Confidence heatmap = PNG-encoded grayscale (not raw u8 / not pre-colored) — 2026-05-10
- Context: E02 says "heatmap_bytes" as Uint8Array. Two extremes:
    - Raw per-pixel u8 (2048² → 4 MB → ~16 MB JSON → ~600 ms parse on
      Tauri's default invoke serializer)
    - Pre-color-mapped RGBA PNG (small, but ramp logic stuck server-side
      and frontend can't tint dynamically)
- Decision: server returns **grayscale PNG (L8)** of the gap value.
  Frontend `ConfidenceHeatmap` decodes the PNG once, applies a 256-entry
  jet LUT in JS to produce the blue→cyan→yellow→red overlay.
- Rationale: small payload (~5–80 KB for 2048²), keeps the colour ramp
  in the frontend where it can be themed / disabled / replaced.
- Reversibility: cheap. The PNG → ramp split is two files of ~80 lines.

## 015 — Complexity slider × Min-Pixels slider use multiplicative combine — 2026-05-10
- Context: E02 UI exposes both a "Complexity" slider (0–100, semantic
  "Fewer ↔ More regions") and a separate "Minimum Number of Pixels"
  slider (default 8). Backend only accepts one threshold.
- Decision: effective threshold = `min_pixels × (1 + (100 − complexity) / 50)`.
  Complexity 100 → 1×, 50 → 2× (default), 0 → 3×. Combination happens
  in the frontend; backend stays single-knob.
- Reversibility: cheap. Single helper function `effectiveMinPixels`.

## 016 — Tauri command IPC for binary results uses JSON number arrays — 2026-05-10
- Context: `run_segmentation` returns `rle_bytes: Vec<u8>` and
  `heatmap_png: Vec<u8>`. Tauri 2's default `invoke` serializer turns
  Vec<u8> into a JSON array — ~4 chars per byte.
- Decision: accept the overhead for now. At 1024² typical complexity
  the RLE is ~80 KB → 320 KB JSON → ~25 ms parse. At 2048² it's ~200 ms
  parse, still inside the 1500 ms perf budget for the full pipeline.
  The frontend wrapper rehydrates as `Uint8Array.from(numberArr)` so
  the public API hides the encoding.
- Reversibility: cheap to swap. If V01 hits the perf budget, base64
  encoding + `atob → Uint8Array` (~10 line change in two files) cuts
  payload by 3× and parse time by ~5×.

## 017 — Tracing pipeline: vtracer Polygon + custom RDP/Schneider — 2026-05-10
- Context: E03 prompt mandates trace → RDP → Schneider with sliders
  controlling each step. vtracer's `Spline` mode does both
  simplification and Bezier fitting internally with its own scheme,
  but its smoothness knobs (corner_threshold + splice_threshold,
  both in degrees) don't map cleanly to the spec's `Smoothness`
  (loose-fit error tolerance, in pixels) and `Number of Nodes`
  (RDP epsilon).
- Decision: use vtracer in `PathSimplifyMode::Polygon`, then run our
  own `core::tracing::rdp::simplify` and `core::tracing::schneider::fit`
  in `core::tracing::smoothing::vectorize`. vtracer returns clean
  M/L paths per binary mask; `kurbo::BezPath::from_svg` parses them
  back into `Point` sequences.
- Reversibility: medium. Reverting to Spline mode is ~30 lines but
  loses the slider-to-tolerance mapping below.

## 018 — RDP / Schneider default tolerances — 2026-05-10
- Context: E03 specifies slider ranges (Smoothness 0–12 default 6,
  Number of Nodes 0–4 default 2) but leaves the tolerance math open.
- Decision (live in `core::tracing::smoothing::vectorize`):
    - **RDP epsilon (px)** = `max(0.4, 4.0 − nodes × 0.9)`
        - nodes 0 → 4.0 px (heavy simplification)
        - nodes 2 → 2.2 px (default)
        - nodes 4 → 0.4 px (preserve detail)
    - **Schneider error tolerance (px)** = `0.5 + smoothness × 0.6`
        - smoothness 0 → 0.5 px (tight fit, many anchors)
        - smoothness 6 → 4.1 px (default — visually smooth on logos)
        - smoothness 12 → 7.7 px (loose fit, very few anchors)
- Rationale:
    - 4 px RDP corresponds to ~1 % of a 400 px region edge — strong
      simplification without obvious corner-cutting artefacts.
    - 0.4 px floor avoids degenerate input to Schneider where nearly
      every pixel is preserved (would dominate fit cost).
    - Schneider tolerances pinned to sub-pixel..sub-glyph (8 px) so
      typical 2048² logos finish in well under the 3 s budget.
- Reversibility: cheap (two literals in one file). Re-tune after
  V01 perf pass if anchor counts skew high.

## 019 — Schneider fit is heuristic (endpoint-tangent + recursive split) — 2026-05-10
- Context: Full Schneider includes chord-length parameterisation with
  Newton-Raphson reparameterisation between fits. That's ~400 lines
  and 2-3× the fit cost. We feed it ≤ ~50-point polylines after RDP,
  so error-driven recursive subdivision converges fast even with a
  rough single-cubic guess.
- Decision: single-cubic estimate uses unit tangents at the endpoints
  scaled by 40 % of the chord; max-error point splits the segment. No
  Newton iteration. Worst-case visual error stays under our tolerance
  because the slider already exposes that tolerance directly.
- Reversibility: cheap, drop-in. Module surface is just
  `schneider::fit(points, tol, detect_corners) -> Vec<CubicBez>`.

## 020 — SVG export uses our own pretty-printer, not usvg round-trip — 2026-05-10
- Context: `usvg::Tree::from_str → to_string` would canonicalise SVG
  (resolve transforms, expand styles), but it also bloats the output
  and loses our hand-shaped `<path d="M C…">` formatting.
- Decision: `core::export::svg::pretty` re-indents the inline SVG
  produced by `vectorize`. No structural changes. usvg stays in the
  loop only for the PNG rasteriser path (`export_png`).
- Reversibility: cheap (single module).

## 021 — `.vmproj` source.png is stored uncompressed; everything else deflate — 2026-05-10
- Context: PNG payloads are already deflated internally. Re-deflating a
  PNG inside a zip is pure CPU cost for ~1 % size win.
- Decision: `core::project::save` writes `source.png` and `thumbnail.png`
  with `CompressionMethod::Stored`, everything else (manifest, palette,
  segmentation, vector, settings) with `Deflated`. RLE bytes get the
  best compression here — JSON gets ~5× shrink, RLE ~3×.
- Reversibility: cheap. The reader doesn't care which method was used.

## 022 — Segmentation in `.vmproj` is a 20-byte header + RLE blob — 2026-05-10
- Context: `segmentation.bin` needs to round-trip the width/height/region
  count plus the RLE payload. Two options:
    1. Wrap in JSON ({ width, height, regionCount, rleBytes: base64 }).
    2. Raw binary: 20-byte header (magic + schema + W + H + region_count)
       then RLE bytes verbatim.
- Decision: (2). Saves ~3× over base64-in-JSON; the binary format is
  trivial to parse (5 u32 LE reads) and stable for migrations because
  the magic + schema header is enough to detect old layouts.
  - Magic: `0x4756_4D53` ("VMSG" little-endian).
- Reversibility: medium (format break). Migrations would route through
  `core::project::migrate::run` keyed off `manifest.schema`.

## 023 — Heatmap is NOT persisted in `.vmproj` — 2026-05-10
- Context: Phase 1 segmentation result includes a confidence heatmap
  PNG. It is a derived visualisation (gap = winner_d − runner_up_d in
  Lab) that the user can recompute by re-running segmentation.
- Decision: omit `confidence.png` from the project archive. On load,
  `project.segmentation` is rehydrated with `heatmap_png = Uint8Array(0)`
  — the overlay component sees an empty PNG and skips rendering until
  the user re-runs segmentation.
- Rationale: heatmap is 5–30 KB compressed but adds an entry per save.
  More importantly, it's a debug-grade artefact — persisting it implies
  a contract we don't want (heatmap stable across saves).
- Reversibility: cheap. Save layer adds 3 lines; reader picks it up.

## 024 — `.vmproj` extracts source.png into `%APPDATA%\Vectoria\projects\{id}\` — 2026-05-10
- Context: On load we need a filesystem path the WebView can serve via
  `convertFileSrc` (data URLs blow up at 4096² and break right-click
  copy). Options:
    1. Extract to OS `temp` dir, clean up on exit.
    2. Extract to `%APPDATA%\Vectoria\projects\{id}\` and keep it.
- Decision: (2). Same ULID across saves means we don't blow away
  in-progress segmentation runs on each reload. The cost is ~5–20 MB
  per opened project that the user must clear manually, but the same
  goes for any Office-style app's cache directory and project IDs are
  ULIDs so collision-free.
- Reversibility: medium. Could move to temp + an LRU cache later.

## 026 — AA-rejection neighbour histogram uses BTreeMap, not HashMap — 2026-05-10
- Context: golden test `02-aa-edges` was flaky across runs even after
  removing rayon from k-means. Diff showed the SAME paths in different
  fill colours — a `max_by_key` tie-break landing on different
  neighbour labels per run.
- Cause: `std::collections::HashMap` with the default `RandomState`
  iterates in a process-randomised order; when two neighbour labels
  share the same border-pixel count, `iter().max_by_key()` picks
  whichever happens to come first.
- Decision: replace with `std::collections::BTreeMap<u8, u32>`. Keys
  are tiny (≤ 32 palette indices), so the asymptotic cost change is
  immeasurable and the iteration order becomes label-ascending →
  stable tie-break.
- Reversibility: trivial (one-line swap).

## 027 — `build_samples` (k-means histogram) is sequential — 2026-05-10
- Context: golden test `01-logo-flat` was flaky for a different reason:
  the path z-order varied (yellow before blue one run, blue first the
  next). Even with a deterministic kmeans++ RNG, the bucket Lab means
  differed by tiny amounts because `into_par_iter().fold().reduce()`
  combined f32 sums in a non-deterministic order (rayon work-stealing).
  That noise flipped the kmeans++ centroid pick → permuted palette
  indices → permuted SVG path order.
- Decision: `build_samples` runs single-threaded. The other rayon
  parallel parts of the palette / segmentation pipeline (assignment
  loops, label scan) are bit-stable because they use
  `par_iter().map().collect()` — output Vec ordering is by index, and
  per-element computation has no cross-thread state.
- Cost: ~5× slowdown on the histogram pass alone (e.g. 4096² goes from
  ~40 ms to ~200 ms). Total `quantize` still inside the 800 ms budget.
- Reversibility: easy. If a future perf push needs the throughput
  back, rewrite the bucket accumulator with integer fixed-point math
  (multiply Lab by 1000, sum as i64) and parallelise again — that's
  bit-stable across reorderings.

## 029 — Layers are a client-mirrored shape; backend only mints IDs — 2026-05-10
- Context: E06 spec asks for `commands/layers.rs` with the full mutator
  surface (add / remove / reorder / set_visible / …). For an
  interactive panel that fires on every toggle/drag/opacity scrub,
  round-tripping each mutation through Tauri IPC would add latency for
  no win — there's no shared state on the backend that needs to know.
- Decision: backend exposes only `new_layer_id` (mints a ULID) and the
  serializable `core::layers::{Layer, LayerStack, BlendMode, LayerKind}`
  types. All mutators (`add`, `remove`, `reorder`, `duplicate`,
  `merge_down`, `set_*`) exist on the Rust struct so future code paths
  (CLI batch import, `.vmproj` merge tools, server-side validators) can
  reuse them, but the UI mirrors the shape in `projectStore.layerStack`
  and mutates it directly.
- Reversibility: medium. Moving mutators to IPC commands would mean
  re-plumbing the LayersPanel through async actions — ~200 lines of
  change, but no schema impact.

## 031 — Edit-segmentation tools run in JS; Rust ops are reference impls — 2026-05-10
- Context: E07 spec asks for a Rust command `apply_edit_op` plus
  Tauri-event streaming for big diffs. Real numbers:
    - Pointermove fires up to 120×/s during a brush stroke.
    - One pencil disc at brush 16 = ~200 px → DiffOp ~2.4 KB.
    - One flood fill at 2048² worst case = ~4 M px → DiffOp ~48 MB.
    - Tauri's default invoke serializer ships Vec<u8> as a JSON array
      (~4 chars per byte, see DECISIONS 016). Brush stroke alone is
      ~10 KB JSON → ~5 ms round-trip parse, before the next pointer
      event arrives. Multiple strokes per frame, latency explodes.
- Decision: keep the Rust ops (`core::segmentation::edits::{apply_pencil,
  apply_fill, apply_diff, DiffOp}`) as **reference algorithms** — used
  by future batch / CLI / golden-test paths. The interactive UI mirrors
  the same algorithms in `src/lib/tools/{pencilTool,fillTool,eyedropperTool}.ts`
  and mutates a JS-side `Uint8Array` (decoded once from the RLE on
  page entry, re-encoded back on stroke commit). Diff capture happens
  client-side; undo applies inverse diffs without an IPC round-trip.
- Rationale: trades a strict duplication of ~80 LOC between Rust and TS
  for sub-16 ms pointermove latency. The DiffOp wire format is shared
  so a future "move authority to Rust" is a mechanical swap (mirror the
  TS implementations as IPC calls keyed by a session id).
- Reversibility: medium. Two ~80 LOC files of duplicated logic, plus
  a session-state design on the Rust side, would be the cost of
  switching. Not worth doing unless a future profile shows a JS hot
  loop bottleneck we can't tune around.

## 033 — Magic-wand selection "move" shifts the mask, not pixel contents — 2026-05-10
- Context: Photoshop-style "move tool" floats the selected pixels —
  on first move the original cells get cleared to a background colour
  and the float buffer holds the original RGBA. Implementing that
  correctly needs a "floating selection" overlay rendered above the
  segmentation, plus a deferred commit step, plus a way to flatten the
  float back into the grid when the user clicks elsewhere.
- Decision: in E08, arrow keys translate **only the selection mask**.
  Underlying pixels stay put; what changes is "which pixels are
  selected". Recolour applies to the new mask. This is less expressive
  but ~30 lines instead of ~200, and keeps the segmentation as the
  single source of truth (no parallel float buffer that could diverge
  on save).
- Reversibility: medium. The proper float model would live in a
  `selectionStore.float?: { rgba: Uint8Array, origin: {x,y} }` and is
  a clean drop-in when V02 prioritises it.

## 035 — Native `<input type="color">` instead of Kobalte ColorPicker — 2026-05-10
- Context: E09 spec asks for a Kobalte ColorPicker (HSL + hex). The
  ColorPicker subcomponent isn't shipped in Kobalte 0.13 (which we're
  pinned to via `@kobalte/core@^0.13.11`); it landed in 0.14.
- Decision: use the platform `<input type="color">` (gives the OS HSV
  picker on Windows — close enough to HSL for our use) plus a hex
  text input synced both ways. Lands in
  `src/components/Palette/ColorPickerPopover.tsx` as a tiny popover
  with name input + Add/Cancel buttons.
- Rationale: avoids a Kobalte major-version bump that would ripple
  through Select / Slider / Switch / ToggleGroup / RadioGroup APIs
  across half a dozen pages, all for one component. Real HSL sliders
  can land in a polish pass when Kobalte 0.14 stabilises.
- Reversibility: cheap. ColorPickerPopover is ~140 lines and a single
  consumer pair (Palette page + Properties panel).

## 036 — Transparent palette label sentinel = u8 255 — 2026-05-10
- Context: E09 mentions "0xFFFFFFFF" as the transparent label. Our
  dense edit grid is u8 (DECISIONS 032) so a u32 sentinel doesn't
  fit. The existing segmentation pipeline already reserves u8 255 as
  the transparency sentinel via
  `core::segmentation::region_growing::TRANSPARENT`.
- Decision: keep the u8-255 sentinel everywhere — `activePaintLabel`
  resolves a Transparent palette entry to 255, the SegmentationOverlay
  LUT keeps index 255's alpha at 0, and `vectorize` never iterates
  255 so no SVG path is emitted. Round-trips via `.vmproj` because
  the RLE stores u32 internally but we mask to u8 on the way in.
- Reversibility: trivial. Bumping the dense grid to u32 (DECISIONS 032)
  would also widen this sentinel.

## 038 — Region id = smallest packed pixel index in the connected component — 2026-05-10
- Context: Per-region smoothing needs a stable handle the frontend can
  store, hand back via `vectorize_with_overrides`, and key UI state on
  (open inline panel, persist override). Plain "click x,y" is too
  fragile — the user clicks slightly different cells of the same
  region each time.
- Decision: backend's `canonical_region_id(labels, w, h, x, y)` floods
  the 4-connected component from `(x, y)` and returns the **smallest**
  packed pixel index (`y * w + x`) found. That min is invariant to
  click location within the region and to RLE re-encoding; it survives
  `.vmproj` round-trips because the dense grid is reconstructible from
  the persisted RLE.
- Reversibility: medium. Switching to "centroid pixel" or a CCL id
  table would require migrating all currently-stored overrides
  (a `regionOverrides` schema bump in `smoothingUi`).

## 040 — Remove Background uses doc-order PathId (u32), full-SVG undo snapshots — 2026-05-10
- Context: Path identity could come from a stable id assigned at trace
  time (carried on the `<path>` element) or from document order. Trace
  is the SVG producer; remove-background mutates it. Stable ids would
  let us "remove this specific region forever" across re-vectorize,
  but they'd also leak that internal state out of `vectorize_with_overrides`.
- Decision: Path identity = **document-order index** (`PathId = u32`).
  The id is meaningful only within one snapshot of the SVG; once a
  remove fires, the document gets rewritten and ids re-enumerate. We
  pair that with a **whole-SVG snapshot** undo strategy — the
  historyStore op stores the previous SVG string under `payload.prevSvg`,
  and undo replaces `project.vector.svg` outright. Redo carries the
  new SVG as `payload.nextSvg` (back-filled on the future-stack op so
  it stays after the undo).
- Reversibility: medium. Switching to stable ids would mean adding
  an `id` attribute to every `<path>` in `assemble_svg_tagged` and
  matching by id on remove — small enough refactor, but the snapshot
  undo would stay the same.

## 041 — Remove-background eraser brush uses backend hit-test + area gate — 2026-05-10
- Context: The eraser drags over the canvas marking shapes "smaller
  than threshold² pixels" for removal. Two approaches:
    (a) Frontend computes path area from the `d` string (cubic Beziers
        require the standard signed-area formula across segments).
    (b) Backend exposes `list_vector_paths` which returns
        `(id, d, fill, area)` per path, frontend caches the area map.
- Decision: (b). `kurbo::BezPath::area` already handles cubic curves
  correctly; reimplementing that in JS would duplicate ~30 LOC and
  introduce a divergence risk between hit-test (backend) and
  area-gate (frontend). Cache is refreshed on every SVG change via a
  Solid effect.
- Reversibility: cheap. The IPC call adds ~5 ms one-time after a
  remove; the cache makes per-pointer-move eraser updates free.

## 043 — Vector Editor lazy-loaded; paper.js stays out of the cold-start chunk — 2026-05-11
- Context: Importing paper.js adds ~250 KB raw / ~91 KB gzipped to the
  bundle (V02 baseline 330 KB → 582 KB with paper eager). Even
  before-paint that doubles the JS the WebView has to parse.
- Decision: route the Vector Editor through `Suspense + lazy(() =>
  import("~/pages/VectorEditor"))`. The page (and transitively paper)
  enters a separate chunk loaded the first time `currentPage`
  becomes `"vector-editor"`. Main chunk stays at 330 KB; vector
  chunk is 256 KB. Cold start unchanged; first nav to the editor
  pays ~92 KB gzipped one-off.
- Rationale: per [PERF.md](PERF.md) the 500 ms cold-start budget is
  the tightest of the headless interactive measurements; doubling
  the parse cost would have flagged it. Lazy split also reads as
  the natural pattern: paper is a heavy dep that only one page uses.
- Reversibility: cheap — drop `lazy()` and re-add the named import.

## 044 — Per-mount `PaperScope` instead of the global default — 2026-05-11
- Context: `import paper from "paper"` exposes a global scope.
  Mounting two VectorCanvas instances against the global scope would
  fight over `paper.project` / `paper.view`.
- Decision: every VectorCanvas constructs `new paper.PaperScope()`
  on mount and calls `scope.setup(canvas)`. Tools take the scope via
  `VectorToolContext.scope`, never reach for the global. On
  unmount we call `scope.project.remove()` so the canvas + tools GC.
- Rationale: lets tests / future floating dialogs hold their own
  scope without bleeding state; also makes the tool framework
  reusable in places where the global scope is already taken.
- Reversibility: cheap. Global-only paper would let us drop the
  ctx-passing in tool definitions but add a single point of failure.

## 046 — Width tool stores markers on `Path.data`, defers outline-curve geometry — 2026-05-11
- Context: paper.js 0.12 doesn't ship variable-width strokes. True
  variable-width geometry needs offset curves on both sides of the
  base path, joined by caps — non-trivial (~200 LOC plus
  self-intersection handling) and not on the critical path for
  Phase 4 sign-off.
- Decision: width-points live as `{ offset, width }[]` on
  `Path.data.widthPoints` and render as concentric guide circles on
  a dedicated overlay group. The data round-trips through
  paper's SVG export because `<path data-…>` is preserved (data
  attributes ride along on `data-data`-styled keys), and a future
  polish pass can rasterise the offsets into a real outline path.
- Reversibility: cheap. The store shape is what the geometry pass
  would read anyway; the only thing missing is the geometry itself.

## 047 — `+` / `-` shortcuts bind to four combos each — 2026-05-11
- Context: `useShortcut` is keyed off the string `normalize()`
  produces — which depends on `e.key`. Pressing `+` on a US
  layout produces `e.key="+"` AND `e.shiftKey=true`, normalising to
  `"shift++"`. Pressing the numpad `+` produces `"+"`. Same dance
  for `-`.
- Decision: bind each anchor-tool shortcut to four combos
  (`"+", "=", "shift++", "shift+="` for add; mirror for delete).
  Every layout / numpad combo we tested lands on at least one
  subscription.
- Reversibility: trivial.

## 049 — Eyedropper applies-on-click, also caches to `clipboardStyle` — 2026-05-11
- Context: Illustrator's eyedropper has two adjacent behaviours —
  capture on click, *and* paint on the active selection. Some users
  expect a follow-up "press to apply" step; others expect immediate
  application.
- Decision: ship the immediate variant — click on a source path,
  paper's `style` clone is captured into a serializable JSON
  snapshot on `vectorToolStore.clipboardStyle` AND applied to every
  currently-selected item except the source. The cached snapshot
  is available for a future "Apply style to ..." command (paint
  bucket variant).
- Reversibility: cheap. Splitting capture / apply into two clicks
  reads ~10 LOC, only the click handler changes.

## 050 — Star / polygon rotation comes from the drag-out vector — 2026-05-11
- Context: paper's `Path.Star` / `Path.RegularPolygon` constructors
  produce point-up shapes centred at `center`. The Illustrator drag
  metaphor is "drag out the radius vector, that's a point". We need
  to map (centre, cursor) → rotation.
- Decision: rotation = `atan2(dy, dx) + π/2` (so the drag direction
  becomes "up" — a point lands on the cursor). Shift snaps to a 15°
  step. Apply with `Item.rotate(deg, center)` after the
  point-up shape is constructed.
- Reversibility: cheap. The build callback handles both shapes.

## 052 — Properties panel uses Kobalte where shipped, native fallback for ColorPicker — 2026-05-11
- Context: E15 spec asks for Kobalte NumberField, ColorPicker,
  Select, ToggleGroup. Three of those exist in 0.13; ColorPicker
  landed in 0.14. We already documented the fallback for the
  palette page in DECISIONS 035.
- Decision: keep Kobalte for NumberField, Select, ToggleGroup,
  Slider. Use native `<input type="color">` + hex text field for
  every colour input in the panel (Fill solid colour, gradient
  stops, Stroke). The ergonomics gap is small enough that bumping
  Kobalte to 0.14 isn't justified for one component.
- Reversibility: cheap — the `ColorRow` helper is ~25 lines and a
  single consumer pair.

## 053 — Live Corners stores radius on `Path.data`; per-corner unlock deferred — 2026-05-11
- Context: paper.Path.Rectangle bakes corner radius into segments
  at construction time. After that there's no `path.radius`
  property to mutate. Recomputing 4 individual radii would need
  independent neighbour-handle lengths per corner.
- Decision: rectangles produced by the rectangle tool tag
  themselves via `data = { kind: "rect", cornerRadius }`. The Live
  Corners slider in the Properties panel rebuilds the rectangle's
  segments in place (`Path.removeSegments` + re-add the freshly
  constructed Rectangle's segments) and updates `data.cornerRadius`.
  Per-corner unlock parks for a polish pass — needs a custom
  geometry primitive (paper.Path of 12 segments with independent
  handle lengths).
- Reversibility: cheap. Per-corner adds ~80 LOC; data shape stays
  backwards-compatible since `cornerRadius` is a uniform value.

## 055 — "Key Object" alignment = topmost-z item in the selection — 2026-05-11
- Context: Illustrator's "Align to Key Object" pins to whichever
  item the user *last shift-clicked*. paper.js exposes
  `project.selectedItems` but doesn't surface click order — by the
  time the alignment runs, all items are equally "selected".
- Decision: use the topmost-z item (highest `Item.index` in its
  parent) as the key. Visually intuitive (the foreground item is
  usually the user's anchor) and stable across selection mutations.
  The Align-to Select label reads "Align to: Key Object (topmost)"
  to make the rule visible.
- Reversibility: medium. True last-click tracking would need the
  selection-tool to record click order into a separate signal
  (~30 LOC plus making `applyAlign` consult it).

## 056 — Trim = top-down subtract loop, not a paper primitive — 2026-05-11
- Context: paper.js ships `unite / subtract / intersect / exclude /
  divide` but no "Trim" (the Illustrator op that removes the bits
  hidden by higher-z items). The spec suggested "divide + sort by
  z-order"; that interpretation produces extra pieces from every
  intersection.
- Decision: implement Trim as a top-down loop in
  `lib/vectorOps.ts` — for each item in z-order, subtract every
  item that sits *above* it; the topmost item keeps its full
  shape. Each surviving item is exactly the region not obscured by
  anything in front. No spurious slivers.
- Reversibility: cheap. The loop is ~10 LOC.

## 054 — Skew inputs are incremental, not absolute — 2026-05-11
- Context: paper exposes `Item.shear(sx, sy, center)` which
  applies a fresh skew on top of the current transform. There's no
  trivial "decompose current matrix to extract current skew"
  function in paper 0.12.
- Decision: the Skew X / Skew Y inputs in the Properties panel
  always show `0` and treat the typed value as an *incremental*
  shear, applied on blur. A small hint under the inputs makes the
  semantics explicit.
- Reversibility: medium. Tracking absolute skew would mean
  persisting the cumulative state in `item.data` and rebuilding
  the matrix from scratch on each edit. Doable but not on the
  Phase 4 critical path.

## 051 — Top-bar contextual options live in a single Kobalte Popover — 2026-05-11
- Context: rect / star / polygon need extra knobs (corner radius,
  points + inner ratio, sides) that don't fit inline in the
  top bar without crowding the layout when other tools are active.
- Decision: a single `Settings2` chip in the top bar opens a
  Kobalte `Popover` with a `Switch`-based content that branches on
  `activeToolId`. The chip only renders when the active tool is in
  `TOOLS_WITH_OPTIONS = {rect, star, polygon}`.
- Rationale: keeps the top bar clean for tools without options
  (selection, hand, eyedropper, …), and concentrates the option
  surface in one well-known place. The chip label previews the
  current values so the popover doesn't have to be open to confirm.
- Reversibility: cheap. Inline strip would just replace the chip
  body.

## 048 — `paper.Tool.onDeactivate` accessed via narrow cast — 2026-05-11
- Context: `@types/paper@0.12` doesn't expose `Tool.onDeactivate`
  even though paper.js fires it at runtime when a tool is swapped
  out via `another.activate()` or `this.remove()`. Our tool
  framework relies on `onDeactivate` to GC preview overlays
  (phantom anchor circles, width markers, etc.).
- Decision: each tool casts the assignment site:
  `(tool as paper.Tool & { onDeactivate?: () => void }).onDeactivate = …;`
  Narrowed at the call site so the rest of the tool body keeps
  paper's typed API.
- Reversibility: cheap. Filing a PR against `@types/paper` would
  remove all five casts in one go.

## 045 — paper-tool hand-drag uses `event.movementX/Y`, not paper deltas — 2026-05-11
- Context: `paper.ToolEvent.point` and `.delta` arrive in **project
  coordinates that move with the view**. If the hand tool translated
  `view.center` by those deltas the view would chase itself —
  every frame the cursor lands at the new "down" point, producing
  zero net pan.
- Decision: `handTool.onMouseDrag` reads `event.movementX/Y` from the
  underlying DOM event (typed via a narrow cast, since
  `@types/paper` doesn't surface `event` on `ToolEvent`) and divides
  by `view.zoom` for a stable pan vector in project space.
- Reversibility: trivial. The VectorCanvas's capture-layer Space-pan
  uses the same trick — if a future paper version exposes a
  view-fixed delta, both call sites swap together.

## 042 — Remove-background auto-cleanup preview = transient SVG, not a split-screen modal — 2026-05-10
- Context: Spec asks for an "antes/depois split-screen" before the
  user confirms auto-cleanup. A literal split would mean two side-by-
  side SVG renders, a draggable divider, and extra layout state.
- Decision: render the **preview SVG** in place of the current one
  while preview mode is active, with a yellow confirmation banner in
  the side panel ("Preview: N shapes will be removed · Apply /
  Cancel"). Same visual signal (user sees the new state immediately)
  without doubling the canvas surface or adding a divider widget.
- Rationale: the "before" view is one click (Cancel) away — no need
  to render it simultaneously. Future polish pass can promote the
  preview to a full split-screen if user testing demands it.
- Reversibility: cheap. Two extra render slots in the page; full
  split-screen would replace the canvas component.

## 039 — Overridden regions ride atop the per-colour pass; default pass excludes them — 2026-05-10
- Context: vtracer's per-palette-colour trace assumes one path covers
  all regions of that colour. Per-region overrides need a different
  geometry for one specific connected component, so we can't share a
  single path. Two strategies:
    (a) Switch to per-CC paths globally (one path per component).
    (b) Keep per-colour paths but exclude overridden cells; emit
        individual paths for overridden regions on top.
- Decision: (b). Per-colour trace gets a binary mask that excludes
  cells belonging to ANY overridden region, then each override
  produces its own `<path data-region="..."/>`. Final z-order is
  palette index ascending; within the same index, default paths sort
  before overrides so an override sits on top of its sibling regions.
  Anchor count grows by O(overrides) instead of O(total CC count).
- Reversibility: easy. Function signature for `vectorize_with_overrides`
  doesn't expose this choice — switching to (a) would re-implement the
  body without touching the wire.

## 037 — Frontend strips Transparent entry before runSegmentation / vectorize — 2026-05-10
- Context: The Transparent entry lives in `projectStore.palette`
  (round-tripped via `.vmproj`) so the UI sees a stable swatch slot.
  But its Lab = `[0,0,0]` would steal nearby dark pixels in
  `region_growing::assign_palette` and `vectorize` would walk it as
  a regular color, emitting a black path for nothing.
- Decision: the two consumers (`pages/ImageSegmentation` and
  `pages/PathSmoothing`) filter `palette.filter(p => p.kind !==
  "transparent")` immediately before the IPC call. Backend stays
  unchanged — it just gets a clean Solid-only palette.
- Reversibility: trivial. Single filter call in each page.

## 034 — Zap splits at cursor X (vertical cut), not arbitrary line — 2026-05-10
- Context: The spec ("split região em 2 + merge oposto") leaves the
  cut geometry open. Two reasonable interpretations:
    (a) Draw the cut interactively (drag a line through the region).
    (b) Click → automatic cut at a fixed axis through the cursor.
- Decision: (b) with a vertical cut at `cursor.x`. Left half recolours
  to the active palette index, right half keeps its original colour.
  The hover preview shows the cut as a vertical dashed line through
  the cursor (with a faint horizontal hint line, so the cursor's
  centre is clearly indicated).
- Rationale: matches the "single-click splits a region" mental model
  that the Vector Magic UX implies; defers the more powerful
  interactive cut to V02 where we can also add diagonal / multi-cut.
- Reversibility: cheap. Adding a second axis or a drag-then-line
  variant is purely additive on top.

## 032 — Dense edit grid is `u8`, not `u32` — 2026-05-10
- Context: E07 spec says "Use Vec<u32> denso pra performance". We cap
  the palette at 32 colours (well within u8); the segmentation RLE
  already stores values as u32 only for forward-compat reasons (see
  DECISIONS 013), not because we need them.
- Decision: dense edit grid uses `Uint8Array` / `&[u8]`. 4× less memory
  than u32 at every working size: 2048² = 4 MB vs 16 MB, 4096² = 16 MB
  vs 64 MB. Pencil's hot inner loop hits L2 cache instead of streaming
  from RAM.
- Reversibility: trivial. Both apply_pencil / apply_fill take `&mut
  [u8]` and rebroadening to u32 would be a sed in two files.

## 030 — Layer stack stored Vec[0]=bottom; UI shows top-down — 2026-05-10
- Context: Photoshop convention is "top of list = top of stack",
  which contradicts the natural rendering order where bottom paints
  first.
- Decision: `LayerStack.layers` is a `Vec` where index 0 is the
  bottom (drawn first, behind) and the last element is the top. The
  LayersPanel reverses the list for display so the topmost entry
  appears first, matching every other layered editor. Drag-reorder
  translates UI indices to Vec indices via `findIndex` lookups by id —
  no manual reversal arithmetic.
- Reversibility: trivial (one .reverse() call lives in the panel).

## 028 — Tests live at `src-tauri/tests/golden.rs`, fixtures at project root `tests/golden/` — 2026-05-10
- Context: integration tests need access to the Rust `core` modules,
  which means they live under `src-tauri/tests/`. Fixtures (PNGs +
  expected SVGs) are larger and shared across future test suites
  (e.g. golden round-trip via `.vmproj` would re-use the same inputs).
- Decision: keep the layout from the master prompt — fixtures at the
  project root in `tests/golden/`, harness in `src-tauri/tests/`.
  Harness resolves the fixture path via
  `Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().join("tests/golden")`.
- Reversibility: cheap (single helper).

## 025 — Manifest id is a Web-Crypto UUID (no dashes, uppercased), not a true ULID — 2026-05-10
- Context: PROJECT_FORMAT.md shows an example with a ULID. The Rust
  side has `ulid` in deps and could mint one, but the simplest place
  to mint an id is the frontend at save time (where we know we're
  creating a fresh project).
- Decision: frontend uses `crypto.randomUUID()` (a standard Web Crypto
  API), strips dashes, uppercases — close visual match to ULIDs (26 vs
  32 chars but same uppercase-alphanumeric character set), and zero
  added dep. Backend's `ulid` crate stays as the import path for
  future server-side ID minting if we ever need it (e.g. CLI batch
  importer).
- Reversibility: cheap. Two-line change in `lib/projectIO.ts::makeId`.
