//! Golden tests for the raster→vector pipeline.
//!
//! Each test feeds a `tests/golden/NN-name.{png,jpg}` through
//! `quantize → segment → vectorize` with **default Advanced** settings
//! and compares a normalised SVG against the matching `*.expected.svg`.
//!
//! Run:
//! ```text
//! cargo test --manifest-path src-tauri/Cargo.toml --test golden -- --nocapture
//! ```
//!
//! Refresh expected files (one or all):
//! ```text
//! $env:UPDATE_EXPECTED = "01-logo-flat"   # single
//! $env:UPDATE_EXPECTED = "all"            # every fixture
//! cargo test --manifest-path src-tauri/Cargo.toml --test golden
//! ```
//!
//! See `tests/golden/README.md` for fixture conventions.

use std::path::{Path, PathBuf};

use vectoria_lib::core::palette::{quantize, Sensitivity};
use vectoria_lib::core::segmentation::{aa_rejection, region_growing, AaMode};
use vectoria_lib::core::tracing::{vectorize, SmoothingConfig};

/// Defaults match the Advanced wizard mode that the frontend ships with.
/// They live here, not in a shared const, so a UI default drift can't
/// silently change the goldens — a deliberate test edit is required.
const K: usize = 8;
const COMPLEXITY: u32 = 50;
const BASE_MIN_PIXELS: u32 = 8;
const AA_MODE_STR: &str = "moderate";
const SMOOTHNESS: u32 = 6;
const NUM_NODES: u32 = 2;
const DETECT_CORNERS: bool = true;
const USE_AA: bool = true;

#[test]
fn golden_01_logo_flat() {
    run("01-logo-flat.png");
}

#[test]
fn golden_02_aa_edges() {
    run("02-aa-edges.png");
}

#[test]
fn golden_03_photo_thumb() {
    run("03-photo-thumb.jpg");
}

fn run(filename: &str) {
    let dir = golden_dir();
    let input = dir.join(filename);
    let stem = stem(filename);
    let expected_path = dir.join(format!("{stem}.expected.svg"));

    let bytes = std::fs::read(&input)
        .unwrap_or_else(|e| panic!("read {}: {e}", input.display()));
    let img = image::load_from_memory(&bytes)
        .unwrap_or_else(|e| panic!("decode {}: {e}", input.display()))
        .to_rgba8();
    let (w, h) = img.dimensions();
    let rgba = img.as_raw();

    let palette = quantize(&bytes, K, &[], Sensitivity::Medium)
        .unwrap_or_else(|e| panic!("quantize: {e}"));

    let (mut labels, _gaps) = region_growing::assign_palette(rgba, &palette);
    let (cc, cc_count) = region_growing::cc_4conn(&labels, w, h);
    let effective_min = effective_min_pixels(BASE_MIN_PIXELS, COMPLEXITY);
    aa_rejection::apply(
        &mut labels,
        &cc,
        cc_count,
        w,
        h,
        AaMode::parse(AA_MODE_STR),
        effective_min,
    );

    let cfg = SmoothingConfig {
        smoothness: SMOOTHNESS,
        num_nodes: NUM_NODES,
        detect_corners: DETECT_CORNERS,
        use_aa: USE_AA,
    };
    let out =
        vectorize(&labels, w, h, &palette, cfg, |_, _| {}).unwrap_or_else(|e| panic!("vectorize: {e}"));
    let actual = normalize(&out.svg);

    if should_update(&stem) {
        std::fs::write(&expected_path, &actual).unwrap_or_else(|e| {
            panic!("write {}: {e}", expected_path.display())
        });
        eprintln!(
            "[update] {} ({} bytes, {} paths, {} anchors)",
            expected_path.display(),
            actual.len(),
            out.path_count,
            out.anchor_count
        );
        return;
    }

    let expected = std::fs::read_to_string(&expected_path).unwrap_or_else(|_| {
        panic!(
            "{} missing — seed it with `$env:UPDATE_EXPECTED = \"{}\"; cargo test --test golden`",
            expected_path.display(),
            stem
        )
    });

    if actual != expected {
        let actual_path = dir.join(format!("{stem}.actual.svg"));
        let _ = std::fs::write(&actual_path, &actual);
        panic!(
            "SVG mismatch for {stem}.\n  expected: {}\n  actual:   {}\n\
             Run with `$env:UPDATE_EXPECTED = \"{stem}\"` to refresh after manual review.",
            expected_path.display(),
            actual_path.display()
        );
    }
}

fn should_update(stem: &str) -> bool {
    match std::env::var("UPDATE_EXPECTED") {
        Ok(v) => {
            let v = v.trim();
            v == "*" || v.eq_ignore_ascii_case("all") || v == stem
        }
        Err(_) => false,
    }
}

/// Mirrors the frontend's effective-min-pixels formula so the test
/// pipeline matches what a default-Advanced user would see. See
/// `src/pages/ImageSegmentation/index.tsx::effectiveMinPixels` and
/// `docs/DECISIONS.md#015`.
fn effective_min_pixels(base: u32, complexity: u32) -> u32 {
    let scaled = (base as f64) * (1.0 + (100.0 - complexity as f64) / 50.0);
    (scaled.round() as u32).max(1)
}

fn golden_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("src-tauri has a parent")
        .join("tests")
        .join("golden")
}

fn stem(filename: &str) -> String {
    Path::new(filename)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(filename)
        .to_string()
}

/// SVG normalisation for stable comparison:
///   1. Truncate every numeric literal to 4 decimal places (strips
///      trailing zeros and bare `.` so `1.2300` → `1.23`).
///   2. Insert `\n` between adjacent tags so diffs are readable.
///   3. Append a trailing newline.
///
/// Path order is preserved — `core::tracing::smoothing::vectorize`
/// already emits `<path>` in palette-index ascending order, which is
/// the canonical z-order.
fn normalize(svg: &str) -> String {
    let truncated = truncate_floats(svg);
    let mut out = String::with_capacity(truncated.len() + truncated.len() / 16);
    let mut prev = '\0';
    for c in truncated.chars() {
        if c == '<' && prev == '>' {
            out.push('\n');
        }
        out.push(c);
        prev = c;
    }
    if !out.ends_with('\n') {
        out.push('\n');
    }
    out
}

fn truncate_floats(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = String::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let c = bytes[i];
        let is_neg_start = c == b'-' && i + 1 < bytes.len() && bytes[i + 1].is_ascii_digit();
        if c.is_ascii_digit() || is_neg_start {
            let start = i;
            if is_neg_start {
                i += 1;
            }
            while i < bytes.len() && bytes[i].is_ascii_digit() {
                i += 1;
            }
            let has_decimal = i < bytes.len() && bytes[i] == b'.';
            if has_decimal {
                i += 1;
                while i < bytes.len() && bytes[i].is_ascii_digit() {
                    i += 1;
                }
                let lit = &s[start..i];
                if let Ok(v) = lit.parse::<f64>() {
                    let rounded = (v * 10000.0).round() / 10000.0;
                    let mut text = format!("{rounded:.4}");
                    while text.ends_with('0') {
                        text.pop();
                    }
                    if text.ends_with('.') {
                        text.pop();
                    }
                    out.push_str(&text);
                    continue;
                }
                out.push_str(lit);
            } else {
                out.push_str(&s[start..i]);
            }
        } else {
            out.push(c as char);
            i += 1;
        }
    }
    out
}
