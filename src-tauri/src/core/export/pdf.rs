//! PDF writer via `printpdf` 0.7.
//!
//! Maps each SVG path to a single `Polygon` per subpath. printpdf's
//! `Polygon { rings: Vec<Vec<(Point, bool)>> }` encodes cubic beziers
//! by interleaving control points flagged `is_curve_handle = true`
//! between regular anchors — exactly the encoding we already produce
//! in `svgpath::Path`, so the mapping is one-to-one with no
//! subdivision.
//!
//! Coordinate system: PDF user space is y-up with origin at the
//! bottom-left of the page; SVG is y-down at top-left. We flip y by
//! `page_h - svg_y` per point rather than emitting a transformation
//! matrix, because printpdf's transform support is awkward and the
//! flip is two arithmetic ops at write time.
//!
//! Unit mapping: 1 SVG unit = 1 PDF point (≈ 1/72"). The artboard W×H
//! in pixels becomes a `W × H` pt page, which printpdf models as
//! millimetres (`Mm(pt × 25.4 / 72)`).

use super::svgdoc::{PathDef, SvgDoc};
use printpdf::path::{PaintMode, WindingOrder};
use printpdf::*;

const PT_TO_MM: f64 = 25.4 / 72.0;

pub fn write(doc: &SvgDoc) -> Result<Vec<u8>, String> {
    let w_pt = doc.width.max(1.0);
    let h_pt = doc.height.max(1.0);
    let w_mm = Mm((w_pt * PT_TO_MM) as f32);
    let h_mm = Mm((h_pt * PT_TO_MM) as f32);
    let (pdf, page1, layer1) = PdfDocument::new("Vectoria export", w_mm, h_mm, "vector");
    let layer = pdf.get_page(page1).get_layer(layer1);

    for p in &doc.paths {
        add_path(&layer, p, h_pt);
    }

    let mut buf: Vec<u8> = Vec::with_capacity(8192);
    {
        let mut writer = std::io::BufWriter::new(&mut buf);
        pdf.save(&mut writer).map_err(|e| e.to_string())?;
    }
    Ok(buf)
}

fn add_path(layer: &PdfLayerReference, p: &PathDef, page_h_pt: f64) {
    let Some([r, g, b]) = p.fill else { return };
    layer.set_fill_color(Color::Rgb(Rgb::new(
        r as f32 / 255.0,
        g as f32 / 255.0,
        b as f32 / 255.0,
        None,
    )));
    for sp in &p.data.subpaths {
        let mut points: Vec<(Point, bool)> = Vec::with_capacity(1 + sp.beziers.len() * 3);
        points.push((to_point(sp.start.x, sp.start.y, page_h_pt), false));
        for (c1, c2, end) in &sp.beziers {
            points.push((to_point(c1.x, c1.y, page_h_pt), true));
            points.push((to_point(c2.x, c2.y, page_h_pt), true));
            points.push((to_point(end.x, end.y, page_h_pt), false));
        }
        let poly = Polygon {
            rings: vec![points],
            mode: PaintMode::Fill,
            winding_order: WindingOrder::NonZero,
        };
        layer.add_polygon(poly);
    }
}

fn to_point(x_pt: f64, y_pt: f64, page_h_pt: f64) -> Point {
    // printpdf 0.7 stores Mm as f32 — the slight precision loss vs f64
    // is invisible at print scale, and propagating f32 throughout the
    // SVG pipeline would cost more than this one cast.
    Point::new(Mm((x_pt * PT_TO_MM) as f32), Mm(((page_h_pt - y_pt) * PT_TO_MM) as f32))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::export::svgdoc;

    #[test]
    fn emits_pdf_bytes_with_signature() {
        let doc = svgdoc::parse(
            r##"<svg viewBox="0 0 50 40"><path d="M0 0 L50 0 L50 40 Z" fill="#404040"/></svg>"##,
        );
        let pdf = write(&doc).expect("pdf writer should succeed");
        // PDFs begin with "%PDF-".
        assert!(pdf.starts_with(b"%PDF-"));
        // And end with "%%EOF" (printpdf adds a trailing newline).
        let tail = &pdf[pdf.len().saturating_sub(8)..];
        assert!(tail.windows(5).any(|w| w == b"%%EOF"));
    }
}
