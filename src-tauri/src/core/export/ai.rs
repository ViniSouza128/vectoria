//! Adobe Illustrator (legacy) writer.
//!
//! Older Illustrator versions (≤ 8) read pure EPS with a couple of
//! comment lines added to identify the producer. Modern Illustrator
//! reads our EPS too but a number of import flows (Inkscape, Affinity)
//! still key on the `Adobe_Illustrator_8.0` marker to pick the right
//! parser. We emit the EPS body unchanged and prepend the AI header,
//! so consumers can treat the file as either format.

use super::eps;
use super::svgdoc::SvgDoc;

pub fn write(doc: &SvgDoc) -> String {
    eps::write_with_header(
        doc,
        &[
            "%!PS-Adobe-3.0",
            "%%Creator: Adobe_Illustrator_8.0",
            "%%For: Vectoria",
        ],
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::export::svgdoc;

    #[test]
    fn carries_illustrator_marker() {
        let doc = svgdoc::parse(r##"<svg viewBox="0 0 5 5"><path d="M0 0 L5 0 Z" fill="#000"/></svg>"##);
        let ai = write(&doc);
        assert!(ai.starts_with("%!PS-Adobe-3.0\n"));
        assert!(ai.contains("Adobe_Illustrator_8.0"));
        // Still ends like an EPS document.
        assert!(ai.ends_with("%%EOF\n"));
    }
}
