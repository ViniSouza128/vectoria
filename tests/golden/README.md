# Golden tests

Each `NN-name.{png,jpg}` here is paired with `NN-name.expected.svg`.
The integration test in `src-tauri/tests/golden.rs` runs the full
pipeline with **default Advanced settings** (k = 8, complexity 50,
min-pixels 8, AA Moderate, smoothness 6, num-nodes 2, corners on,
AA engine on) and asserts the normalised output equals the expected
file. The bar moves only when you intend it to — update the expected
and commit deliberately.

## Running

```powershell
cd C:\Users\softk\Desktop\Vectoria
cargo test --manifest-path src-tauri/Cargo.toml --test golden -- --nocapture
```

## Updating an expected file

```powershell
$env:UPDATE_EXPECTED = "01-logo-flat"   # single fixture by stem
$env:UPDATE_EXPECTED = "all"            # every fixture
cargo test --manifest-path src-tauri/Cargo.toml --test golden -- --nocapture
Remove-Item Env:\UPDATE_EXPECTED
```

When a test fails, an `NN-name.actual.svg` snapshot is dropped next
to the expected file so you can open both in your favourite SVG
viewer and decide whether the new output is correct before refreshing.

## Regenerating the source images

Each fixture has a deterministic PowerShell generator under
`generators/`. They're stable on a given Windows build:

```powershell
cd C:\Users\softk\Desktop\Vectoria\tests\golden\generators
.\01-logo-flat.ps1
.\02-aa-edges.ps1
.\03-photo-thumb.ps1
```

After regenerating an input, re-seed the matching expected SVG.

## Current cases (3 of 10)

| File                       | Tests                                       |
|----------------------------|---------------------------------------------|
| `01-logo-flat.png`         | flat colours, no AA — the canary            |
| `02-aa-edges.png`          | same shapes, anti-aliased edges → AA pass   |
| `03-photo-thumb.jpg`       | gradient + noise + JPEG artefacts           |

Remaining cases from the Phase-1 budget (transparency, complex,
heavy JPEG noise, low/high resolution, dark, light) are tracked in
[STATUS.md](../../docs/STATUS.md) and will land as the matching
features mature.

## What this protects against

- Regressions in vtracer / palette / segmentation tuning
- Changes to default Advanced settings
- Numerical instability across Rust toolchain upgrades

## What this does NOT cover

- Rendering correctness on the canvas (manual eyes + perf suite)
- User-edit operations (those have unit tests in their modules)
- Cross-format export equivalence (see `tests/export/` once it lands)

## Determinism notes

The pipeline was made bit-stable for these tests by:

- Switching `aa_rejection`'s neighbour histogram from `HashMap` to
  `BTreeMap` so tie-breaks in `max_by_key` are deterministic.
- Making `core::palette::kmeans::build_samples` sequential so f32
  summation order doesn't depend on rayon's work-stealing.

See [DECISIONS 026 and 027](../../docs/DECISIONS.md) for the rationale.
