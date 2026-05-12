//! V01 perf bench: drives the raster→vector pipeline on a 2048×2048
//! synthetic image and prints per-stage timings.
//!
//! Run:
//! ```text
//! cargo run --release --manifest-path src-tauri/Cargo.toml --example perf_2048
//! ```
//!
//! Captures the timings that PERF.md asks for without requiring an
//! interactive Tauri session.

use std::time::Instant;

use vectoria_lib::core::palette::{quantize, Sensitivity};
use vectoria_lib::core::segmentation::{aa_rejection, region_growing, AaMode};
use vectoria_lib::core::tracing::{vectorize, SmoothingConfig};

const W: u32 = 2048;
const H: u32 = 2048;

fn main() {
    println!("=== Vectoria perf bench @ {W}×{H} ({} MP) ===", (W * H) / 1_000_000);

    let t = Instant::now();
    let rgba = synth_image();
    println!("[synth ]   {:>5} ms — generate scene", t.elapsed().as_millis());

    let t = Instant::now();
    let png = encode_png(&rgba);
    println!(
        "[encode]   {:>5} ms — PNG {} KB",
        t.elapsed().as_millis(),
        png.len() / 1024
    );

    let t = Instant::now();
    let img = image::load_from_memory(&png).unwrap().to_rgba8();
    let (iw, ih) = img.dimensions();
    let rgba = img.as_raw();
    println!("[decode]   {:>5} ms", t.elapsed().as_millis());

    let t = Instant::now();
    let palette = quantize(&png, 8, &[], Sensitivity::Medium).unwrap();
    let quantize_ms = t.elapsed().as_millis() as u64;
    println!(
        "[quantize] {quantize_ms:>5} ms — k=8 medium → {} colours",
        palette.len()
    );

    let t = Instant::now();
    let (mut labels, _gaps) = region_growing::assign_palette(rgba, &palette);
    let assign_ms = t.elapsed().as_millis() as u64;
    println!("[assign ]  {assign_ms:>5} ms");

    let t = Instant::now();
    let (cc, cc_count) = region_growing::cc_4conn(&labels, iw, ih);
    let cc_ms = t.elapsed().as_millis() as u64;
    println!("[cc 4conn] {cc_ms:>5} ms — {cc_count} components");

    let t = Instant::now();
    aa_rejection::apply(&mut labels, &cc, cc_count, iw, ih, AaMode::Moderate, 16);
    let aa_ms = t.elapsed().as_millis() as u64;
    println!("[aa-rej ]  {aa_ms:>5} ms");

    let t = Instant::now();
    let (_, cc_after) = region_growing::cc_4conn(&labels, iw, ih);
    let cc2_ms = t.elapsed().as_millis() as u64;
    println!("[cc post]  {cc2_ms:>5} ms — {cc_after} regions after AA");

    let t = Instant::now();
    let cfg = SmoothingConfig {
        smoothness: 6,
        num_nodes: 2,
        detect_corners: true,
        use_aa: true,
    };
    let out = vectorize(&labels, iw, ih, &palette, cfg, |_, _| {}).unwrap();
    let vectorize_ms = t.elapsed().as_millis() as u64;
    println!(
        "[vector ]  {vectorize_ms:>5} ms — {} paths · {} anchors · {} KB SVG",
        out.path_count,
        out.anchor_count,
        out.svg.len() / 1024
    );

    let segment_total = assign_ms + cc_ms + aa_ms + cc2_ms;
    let pal_plus_seg = quantize_ms + segment_total;

    println!();
    println!("=== Budgets (§6 of master prompt) ===");
    println!(
        "  palette + segmentation: {pal_plus_seg:>5} ms  (target ≤ 1500)   {}",
        verdict(pal_plus_seg, 1500)
    );
    println!(
        "  vectorize:              {vectorize_ms:>5} ms  (target ≤ 3000)   {}",
        verdict(vectorize_ms, 3000)
    );
}

fn verdict(actual: u64, target: u64) -> &'static str {
    if actual <= target {
        "PASS"
    } else {
        "FAIL"
    }
}

/// Five-region synthetic scene that exercises every stage:
/// background + outer ring + inner disc + four quadrant patches.
/// Drawn pixel-perfect (no AA), so segmentation produces clean regions.
fn synth_image() -> Vec<u8> {
    let mut rgba = vec![255u8; (W as usize) * (H as usize) * 4];
    let cx = (W as f32) / 2.0;
    let cy = (H as f32) / 2.0;
    let outer = (W as f32) * 0.45;
    let mid = (W as f32) * 0.30;
    let inner = (W as f32) * 0.15;
    for y in 0..H {
        for x in 0..W {
            let i = ((y * W + x) * 4) as usize;
            let dx = x as f32 - cx;
            let dy = y as f32 - cy;
            let r = (dx * dx + dy * dy).sqrt();
            let (cr, cg, cb) = if r > outer {
                (255, 255, 255)
            } else if r > mid {
                (32, 32, 32)
            } else if r > inner {
                let east = dx >= 0.0;
                let south = dy >= 0.0;
                match (east, south) {
                    (false, false) => (44, 160, 44),  // NW green
                    (true, false) => (31, 119, 180),  // NE blue
                    (false, true) => (255, 187, 30),  // SW gold
                    (true, true) => (148, 103, 189),  // SE purple
                }
            } else {
                (214, 39, 40) // red core
            };
            rgba[i] = cr;
            rgba[i + 1] = cg;
            rgba[i + 2] = cb;
            rgba[i + 3] = 255;
        }
    }
    rgba
}

fn encode_png(rgba: &[u8]) -> Vec<u8> {
    let mut buf = Vec::new();
    let img = image::RgbaImage::from_raw(W, H, rgba.to_vec()).unwrap();
    img.write_to(&mut std::io::Cursor::new(&mut buf), image::ImageFormat::Png)
        .unwrap();
    buf
}
