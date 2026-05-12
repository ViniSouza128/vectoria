//! Encapsulated PostScript Level 2 writer.
//!
//! Maps each `<path>` element to a PS path:
//!   - `moveto`            for subpath starts
//!   - `curveto`           for every cubic-bezier segment (since our
//!                          parser lowered lines to degenerate cubics,
//!                          the PS reader sees clean Bézier output and
//!                          we never emit `lineto`)
//!   - `closepath`         on closed subpaths
//!   - `setrgbcolor` + `fill` per element
//!
//! Coordinate system: SVG is y-down with origin at top-left; PS is
//! y-up with origin at bottom-left. We translate by `(0, H)` and
//! scale by `1, -1` once in the prologue so the rest of the document
//! reads in SVG coords. The %%BoundingBox + the per-page setup math
//! stay aware of this.
//!
//! Output is plain ASCII so it round-trips through Inkscape / Illustrator
//! without a binary-safe step.

use super::svgdoc::SvgDoc;
use std::fmt::Write as _;

pub fn write(doc: &SvgDoc) -> String {
    let mut out = String::with_capacity(4096);
    write_header(&mut out, doc);
    write_prologue(&mut out, doc);
    for p in &doc.paths {
        write_path(&mut out, p);
    }
    out.push_str("\nshowpage\n%%Trailer\n%%EOF\n");
    out
}

/// Variant used by the AI writer: same body, different opening line
/// so Illustrator's parser recognises the producer.
pub fn write_with_header(doc: &SvgDoc, header_lines: &[&str]) -> String {
    let mut out = String::with_capacity(4096);
    for line in header_lines {
        out.push_str(line);
        out.push('\n');
    }
    write_header_body(&mut out, doc);
    write_prologue(&mut out, doc);
    for p in &doc.paths {
        write_path(&mut out, p);
    }
    out.push_str("\nshowpage\n%%Trailer\n%%EOF\n");
    out
}

fn write_header(out: &mut String, doc: &SvgDoc) {
    out.push_str("%!PS-Adobe-3.0 EPSF-3.0\n");
    write_header_body(out, doc);
}

fn write_header_body(out: &mut String, doc: &SvgDoc) {
    let w = doc.width.ceil() as i64;
    let h = doc.height.ceil() as i64;
    let _ = writeln!(out, "%%Creator: Vectoria");
    let _ = writeln!(out, "%%Title: vectoria-export");
    let _ = writeln!(out, "%%BoundingBox: 0 0 {w} {h}");
    let _ = writeln!(out, "%%HiResBoundingBox: 0 0 {} {}", doc.width, doc.height);
    let _ = writeln!(out, "%%LanguageLevel: 2");
    let _ = writeln!(out, "%%Pages: 1");
    let _ = writeln!(out, "%%EndComments");
}

fn write_prologue(out: &mut String, doc: &SvgDoc) {
    // Flip y to match SVG once, so every subsequent `moveto`/`curveto`
    // is in raw SVG coordinates (no per-point negation).
    let _ = writeln!(out, "gsave");
    let _ = writeln!(out, "0 {h} translate", h = doc.height);
    let _ = writeln!(out, "1 -1 scale");
}

fn write_path(out: &mut String, p: &super::svgdoc::PathDef) {
    let Some([r, g, b]) = p.fill else {
        // No fill = nothing to render. Skip silently — matches the
        // SVG renderer behaviour (paper.js `<path fill="none">`).
        return;
    };
    let _ = writeln!(
        out,
        "{:.4} {:.4} {:.4} setrgbcolor",
        r as f64 / 255.0,
        g as f64 / 255.0,
        b as f64 / 255.0
    );
    out.push_str("newpath\n");
    for sp in &p.data.subpaths {
        let _ = writeln!(out, "{:.4} {:.4} moveto", sp.start.x, sp.start.y);
        for (c1, c2, end) in &sp.beziers {
            let _ = writeln!(
                out,
                "{:.4} {:.4} {:.4} {:.4} {:.4} {:.4} curveto",
                c1.x, c1.y, c2.x, c2.y, end.x, end.y
            );
        }
        if sp.closed {
            out.push_str("closepath\n");
        }
    }
    // SVG default fill rule is nonzero; use `fill` (matches).
    out.push_str("fill\n");
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::export::svgdoc;

    #[test]
    fn emits_header_and_one_fill() {
        let doc = svgdoc::parse(
            r##"<svg viewBox="0 0 10 10"><path d="M0 0 L10 0 L10 10 Z" fill="#FF8000"/></svg>"##,
        );
        let ps = write(&doc);
        assert!(ps.starts_with("%!PS-Adobe-3.0 EPSF-3.0"));
        assert!(ps.contains("%%BoundingBox: 0 0 10 10"));
        assert!(ps.contains("setrgbcolor"));
        assert!(ps.contains("moveto"));
        assert!(ps.contains("curveto"));
        assert!(ps.contains("closepath"));
        assert!(ps.contains("fill\n"));
        assert!(ps.ends_with("%%EOF\n"));
    }

    #[test]
    fn skips_paths_with_no_fill() {
        let doc = svgdoc::parse(
            r##"<svg viewBox="0 0 10 10"><path d="M0 0 L10 10" fill="none"/></svg>"##,
        );
        let ps = write(&doc);
        assert!(!ps.contains("setrgbcolor"));
    }
}
