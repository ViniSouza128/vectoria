//! V06 perf bench: synthesises a 5000-path SVG and times the export
//! writers (pretty SVG / EPS / PDF / EMF / DXF / raster trio) so the
//! "Export SVG (5000 paths) < 500 ms" budget from §6 of the master
//! prompt can be verified headlessly.
//!
//! Run:
//! ```text
//! cargo run --release --manifest-path src-tauri/Cargo.toml --example perf_export_5000
//! ```

use std::time::Instant;
use vectoria_lib::core::export::{eps, pdf, raster, svg as svg_writer, svgdoc};

const COUNT: usize = 5000;
const W: u32 = 4096;
const H: u32 = 4096;

fn build_inline_svg() -> String {
    let mut s = String::with_capacity(COUNT * 96);
    s.push_str(&format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">"#
    ));
    for i in 0..COUNT {
        // A small cubic-bezier triangle-ish loop per path, palette
        // spread across 256 colors so the encoder hits a realistic
        // colour cardinality.
        let cx = (i as u32 * 31) % W;
        let cy = (i as u32 * 17) % H;
        let r = (cx + cy) / 32 + 1;
        let r2 = r * 2;
        let r3 = r * 3;
        let color = i as u32 & 0xff_ff_ff;
        s.push_str(&format!(
            r##"<path d="M{cx} {cy} C{x1} {y1} {x2} {y2} {x3} {y3} Z" fill="#{color:06X}"/>"##,
            cx = cx,
            cy = cy,
            x1 = cx + r,
            y1 = cy + r2,
            x2 = cx + r2,
            y2 = cy + r3,
            x3 = cx + r3,
            y3 = cy,
        ));
    }
    s.push_str("</svg>");
    s
}

fn main() {
    println!("=== Vectoria export bench: {COUNT} paths @ {W}×{H} ===");
    let t0 = Instant::now();
    let inline = build_inline_svg();
    let synth_ms = t0.elapsed().as_millis() as u64;
    println!("[synth   ] {synth_ms:>5} ms — {} chars", inline.len());

    let t0 = Instant::now();
    let _pretty = svg_writer::pretty(&inline);
    let svg_ms = t0.elapsed().as_millis() as u64;
    println!("[svg     ] {svg_ms:>5} ms");

    let t0 = Instant::now();
    let doc = svgdoc::parse(&inline);
    let parse_ms = t0.elapsed().as_millis() as u64;
    println!("[parse   ] {parse_ms:>5} ms — {} paths", doc.paths.len());

    let t0 = Instant::now();
    let _eps = eps::write(&doc);
    let eps_ms = t0.elapsed().as_millis() as u64;
    println!("[eps     ] {eps_ms:>5} ms");

    let t0 = Instant::now();
    let _pdf = pdf::write(&doc).expect("pdf");
    let pdf_ms = t0.elapsed().as_millis() as u64;
    println!("[pdf     ] {pdf_ms:>5} ms");

    let t0 = Instant::now();
    let _png = raster::rasterise(&inline, raster::RasterOpts { width: 512, height: 512 })
        .expect("rasterise");
    let png_ms = t0.elapsed().as_millis() as u64;
    println!("[raster  ] {png_ms:>5} ms — 512×512");

    println!();
    println!("=== §6 budget — Export SVG (5000 paths) ===");
    let total = svg_ms;
    let target = 500;
    let verdict = if total <= target { "PASS" } else { "FAIL" };
    println!("  svg_writer::pretty: {total} ms  (target ≤ {target})   {verdict}");
}
