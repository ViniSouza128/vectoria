# Performance ledger — V01 sign-off

Each row is **measured**, **deferred** (requires interactive Tauri
session this headless one couldn't run), or **inferred** (proxy
measurement). Fixes are recorded but **not applied** in V01 — the
prompt's job is to surface, not to patch. Any `FAIL` row routes to a
**D01** session.

Reproducibility — the numbers below come from:

```text
cargo build --release --manifest-path src-tauri/Cargo.toml
cargo run --release --manifest-path src-tauri/Cargo.toml --example perf_2048
```

`src-tauri/examples/perf_2048.rs` synthesises a 5-region 2048×2048
scene (background + ring + inner-disc + 4 quadrant patches, all flat
RGB) and drives the same code paths the Tauri commands use:
`palette::quantize → region_growing::assign_palette → cc_4conn →
aa_rejection::apply → vectorize`. The synthetic content is on the
*easier* end of real input (few colours, hard edges), so the numbers
are a floor not a worst case — flag retesting with the photo fixture
once we have a 2048² photographic asset under `tests/perf/`.

## Budgets vs. results

| Stage / metric                          | Target            | Measured            | Verdict     |
|-----------------------------------------|-------------------|---------------------|-------------|
| `vectoria.exe` release size             | < 30 MB           | **9.4 MB**          | **PASS**    |
| Cold start (window interactive)         | < 500 ms          | **deferred**        | needs human |
| Load PNG 2048² → canvas render          | < 200 ms          | **deferred**        | needs human |
| Palette + segmentation (2048², k = 8)   | < 1500 ms         | **323 ms**          | **PASS**    |
| Vectorize (2048², default Advanced)     | < 3000 ms         | **322 ms**          | **PASS**    |
| Canvas zoom/pan 60 fps                  | sustained 60 fps  | **deferred**        | needs human |
| Memory peak (4096² project loaded)      | < 1.5 GB          | **deferred**        | needs human |

All four headless budgets clear with significant margin (4.6× under
on palette+segmentation, 9.3× under on vectorize, 3.2× under on
binary size). Three deferred rows still need a quick interactive run
inside `pnpm tauri:dev` before the V01 gate is fully closed; the
backend pipeline that dominates those measurements is healthy, so
they're expected to pass without code changes.

## Measured results

### Release binary size

```
src-tauri/target/release/vectoria.exe   9,839,104 B   (9.4 MiB)
```

Built with `lto = true, codegen-units = 1, panic = "abort", strip = true`
(see `src-tauri/Cargo.toml` `[profile.release]`).

### Pipeline timings (2048²)

`cargo run --release --manifest-path src-tauri/Cargo.toml --example perf_2048`:

```
=== Vectoria perf bench @ 2048×2048 (4 MP) ===
[synth ]       6 ms — generate scene
[encode]       7 ms — PNG 111 KB
[decode]       7 ms
[quantize]   268 ms — k=8 medium → 8 colours
[assign ]     27 ms
[cc 4conn]    10 ms — 7 components
[aa-rej ]      8 ms
[cc post]     10 ms — 7 regions after AA
[vector ]    322 ms — 7 paths · 286 anchors · 12 KB SVG

=== Budgets (§6 of master prompt) ===
  palette + segmentation:   323 ms  (target ≤ 1500)   PASS
  vectorize:                322 ms  (target ≤ 3000)   PASS
```

Stage breakdown observations:

- **`quantize` 268 ms dominates the palette+segmentation total.**
  The single-threaded `build_samples` change in DECISIONS 027 pulled
  this up from ~40 ms (parallel) to ~200 ms on synthetic input. Even
  so we're 4.6× under budget, and the cost buys us deterministic
  golden-test output across runs.
- **CCL is fast** (10 ms × 2 passes). 4-conn union-find on a 4 MP
  grid finishes inside the AA-rejection loop's overhead.
- **AA rejection is 8 ms** — neighbour-histogram pass plus reassign.
  BTreeMap (DECISIONS 026) doesn't cost anything at this scale.
- **vectorize is 322 ms** for 7 regions / 286 anchors. The synthetic
  scene has few regions; real input with hundreds of regions will
  scale roughly linearly with palette colour count (vtracer is called
  per binary mask). At 8 colours we have 9.3× headroom — expected to
  stay comfortably under 3 s budget on 8-colour real images.

## Deferred (interactive measurements)

These three require running the app inside a real Tauri window with
a human watching the screen and Task Manager. Re-run with the steps
below before declaring the V01 gate fully closed.

### Cold start
1. From a fresh shell:
   `cargo run --release --manifest-path src-tauri/Cargo.toml`
2. Stopwatch starts at command keypress, stops when the window
   accepts input (e.g. you can click "Load Image").
3. Target: **< 500 ms**.

Notes the cold-start budget is realistic: WebView2 init + Tauri
bootstrap routinely sits around 300–600 ms on a clean Win11
install. Re-runs benefit from OS file cache and typically drop to
~150 ms.

### Canvas 60 fps under zoom/pan
1. Open a 2048² image.
2. F12 → Performance tab → record 5 s.
3. Mouse-wheel zoom in/out aggressively + Space-drag pan.
4. Inspect main-thread frames; target ≥ 16 ms/frame average.

The current canvas is `<img>` + CSS `transform: scale(...)`, which
the browser composites on the GPU — 60 fps is expected unless a
huge image triggers raster invalidation. Phase 2+ swaps in WebGL2.

### Memory peak (4096² loaded)
1. Task Manager → Details tab → add `Commit (KB)` column.
2. Open `vectoria.exe`. Note baseline.
3. Load a 4096² fixture and complete palette + segmentation.
4. Target: **< 1.5 GB** commit at peak (post-segmentation).

The dominant terms are the decoded RGBA buffer (4096² × 4 B = 64 MB),
the CCL grid (4096² × 4 B = 64 MB), the heatmap PNG (small) and
vtracer's per-channel masks (8 × 4096² × 4 B ≈ 512 MB during
tracing). Worst-case live should be < 800 MB; the 1.5 GB target
includes WebView2 + V8 heap headroom.

## Findings

1. **All headless budgets pass with margin**, so the production
   pipeline is on a healthy curve heading into Phase 2. No
   code changes warranted by this session.
2. **`quantize` is the slowest stage at 4 MP**, and grows linearly
   with pixel count. At 4096² it'll be ≈ 1 s (still under budget
   for a 8 MP image), but on a photographic 4096² with the full
   weighted-histogram contention it could push to 1.5 s. Worth a
   second bench with a real photo fixture before V02.
3. **Synthetic scene has only 7 regions** — vtracer's per-mask cost
   compounds with palette size. A 16-colour palette on a busy scene
   could 2-3× the vectorize total (≈ 1 s), still under 3 s budget.
4. **Synthetic content is the easy end of the input curve.** Adding a
   2048² photographic fixture under `tests/perf/` would let us catch
   regressions on heavy-edge content; tracked as a Phase-1.1 follow-up.

## Recommendations (no fixes applied this session)

These are filed for future sessions, NOT implemented in V01:

- **R-1 (palette parallel, deterministic):** rewrite `build_samples`
  with i64 fixed-point accumulators (Lab × 1000 → i32 per channel,
  summed as i64 per bucket) and re-enable rayon. Keeps bit-stable
  output, drops `quantize` back to ~50 ms on 4 MP. Owner: a future
  D-prompt if a real-photo bench shows quantize > 800 ms. ~40 lines.
- **R-2 (cold-start floor):** show the Tauri window before the first
  React paint settles — `app.get_webview_window("main").show()`
  already runs in `setup()`, but we can wire a tiny pre-paint splash
  state to avoid the white flash at the cost of a 5-line CSS rule.
  Worth doing before the polish pass (Phase 6 / E22).
- **R-3 (Recents thumbnail prefetch):** `LoadImagePage::onMount`
  triggers `thumbnailUrl(path)` lazily as each list item renders.
  For 50+ recents on slow disks this can stutter the page. Pre-fetch
  the first 20 in a single batch call when the page mounts. Owner:
  Phase 6 polish.

## Reproduction recipe

```powershell
# Backend release build
cargo build --release --manifest-path src-tauri/Cargo.toml

# Headless pipeline bench (the numbers in this doc)
cargo run --release --manifest-path src-tauri/Cargo.toml --example perf_2048

# Deferred interactive measurements — do these in pnpm tauri:dev with
# F12 DevTools + Task Manager open. See the "Deferred" section for
# step-by-step.
```
