//! Canonical SVG writer.
//!
//! Re-indents the inline SVG produced by `core::tracing::vectorize` so
//! that what lands on disk is human-readable. We don't validate via usvg
//! here — vectorize() emits a well-formed, namespaced root already, and a
//! round-trip through usvg would slow the export path with no upside for
//! this phase. usvg is reserved for PNG/PDF rasterisation in `commands::vector`.

const INDENT: &str = "  ";

pub fn pretty(inline_svg: &str) -> String {
    let mut out = String::with_capacity(inline_svg.len() + inline_svg.len() / 8);
    let bytes = inline_svg.as_bytes();
    let mut depth: usize = 0;
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'<' {
            let mut end = i + 1;
            while end < bytes.len() && bytes[end] != b'>' {
                end += 1;
            }
            if end >= bytes.len() {
                break;
            }
            let tag = &inline_svg[i..=end];
            let is_close = tag.starts_with("</");
            let self_close = tag.ends_with("/>");
            if is_close && depth > 0 {
                depth -= 1;
            }
            if !out.is_empty() {
                out.push('\n');
            }
            for _ in 0..depth {
                out.push_str(INDENT);
            }
            out.push_str(tag);
            if !is_close && !self_close && !tag.starts_with("<?") && !tag.starts_with("<!") {
                depth += 1;
            }
            i = end + 1;
        } else {
            i += 1;
        }
    }
    out.push('\n');
    out
}
