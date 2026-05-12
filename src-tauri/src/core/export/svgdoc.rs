//! Minimal SVG element walker. Pulls out the artboard size from the
//! root `<svg>` element and a flat list of `(fill_rgb, path_data)`
//! pairs from every `<path>` descendant. Built specifically for the
//! shape of SVG that `core::tracing::vectorize` emits + what paper.js
//! produces via `exportSVG`. Not a general-purpose parser.
//!
//! Why hand-rolled and not `roxmltree`/`xmlparser`? The vector
//! pipeline only emits a tiny grammar (root + `<g>` + `<path>` with a
//! handful of attributes), and the export path runs on the user's
//! save/quick-save hot path. A 200-line state machine keeps the
//! Cargo tree free of another XML crate and reads faster than the
//! generic ones for files in our size range (< 1 MB typical).

use super::svgpath::{self, Path as SvgPath};

#[derive(Debug, Clone)]
pub struct PathDef {
    pub fill: Option<[u8; 3]>,
    pub data: SvgPath,
}

#[derive(Debug, Clone)]
pub struct SvgDoc {
    pub width: f64,
    pub height: f64,
    pub paths: Vec<PathDef>,
}

pub fn parse(svg: &str) -> SvgDoc {
    let bytes = svg.as_bytes();
    let mut i = 0;
    let mut width: f64 = 0.0;
    let mut height: f64 = 0.0;
    let mut paths: Vec<PathDef> = Vec::new();

    while i < bytes.len() {
        if bytes[i] == b'<' {
            let Some(end) = next_byte(bytes, i, b'>') else { break };
            let tag = &svg[i..=end];
            i = end + 1;
            if tag.starts_with("<?") || tag.starts_with("<!") || tag.starts_with("</") {
                continue;
            }
            // Element open: read its name.
            let name = tag_name(tag);
            if name == "svg" {
                let attrs = tag_attrs(tag);
                if let Some(vb) = attrs.get_value("viewBox") {
                    let nums: Vec<f64> = vb
                        .split(|c: char| c.is_whitespace() || c == ',')
                        .filter_map(|s| s.parse::<f64>().ok())
                        .collect();
                    if nums.len() == 4 {
                        width = nums[2];
                        height = nums[3];
                    }
                }
                // viewBox takes precedence (matches our writer); fall
                // back to width/height attrs if viewBox is missing.
                if width == 0.0 || height == 0.0 {
                    if let Some(v) = attrs.get_value("width") {
                        if let Ok(n) = v.trim_end_matches("px").parse::<f64>() {
                            width = n;
                        }
                    }
                    if let Some(v) = attrs.get_value("height") {
                        if let Ok(n) = v.trim_end_matches("px").parse::<f64>() {
                            height = n;
                        }
                    }
                }
            } else if name == "path" {
                let attrs = tag_attrs(tag);
                let d = attrs.get_value("d").unwrap_or_default();
                let fill = attrs
                    .get_value("fill")
                    .and_then(|s| parse_color(&s));
                let data = svgpath::parse(&d);
                if !data.subpaths.is_empty() {
                    paths.push(PathDef { fill, data });
                }
            }
        } else {
            i += 1;
        }
    }

    SvgDoc { width, height, paths }
}

fn next_byte(bytes: &[u8], from: usize, target: u8) -> Option<usize> {
    bytes[from..].iter().position(|b| *b == target).map(|p| from + p)
}

fn tag_name(tag: &str) -> String {
    let s = tag.trim_start_matches('<');
    let s = s.trim_end_matches('>').trim_end_matches('/').trim();
    s.split(|c: char| c.is_whitespace() || c == '>' || c == '/')
        .next()
        .unwrap_or("")
        .to_string()
}

/// A purpose-built name→value map. Linear scan is fine because tags
/// in our pipeline carry at most ~5 attributes.
struct Attrs<'a>(Vec<(&'a str, String)>);

impl<'a> Attrs<'a> {
    fn get_value(&self, name: &str) -> Option<String> {
        self.0
            .iter()
            .find(|(k, _)| *k == name)
            .map(|(_, v)| v.clone())
    }
}

fn tag_attrs(tag: &str) -> Attrs<'_> {
    let mut out: Vec<(&str, String)> = Vec::new();
    let bytes = tag.as_bytes();
    let mut i = 1; // after '<'
    // Skip the element name.
    while i < bytes.len() && !bytes[i].is_ascii_whitespace() {
        if bytes[i] == b'/' || bytes[i] == b'>' {
            return Attrs(out);
        }
        i += 1;
    }
    while i < bytes.len() {
        while i < bytes.len() && (bytes[i].is_ascii_whitespace()) {
            i += 1;
        }
        if i >= bytes.len() || bytes[i] == b'/' || bytes[i] == b'>' {
            break;
        }
        // attr name
        let n0 = i;
        while i < bytes.len() && bytes[i] != b'=' && !bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        let name = &tag[n0..i];
        while i < bytes.len() && (bytes[i].is_ascii_whitespace() || bytes[i] == b'=') {
            i += 1;
        }
        // value: quoted (")
        if i < bytes.len() && (bytes[i] == b'"' || bytes[i] == b'\'') {
            let quote = bytes[i];
            i += 1;
            let v0 = i;
            while i < bytes.len() && bytes[i] != quote {
                i += 1;
            }
            let raw = &tag[v0..i];
            let decoded = unescape_xml(raw);
            out.push((name, decoded));
            if i < bytes.len() {
                i += 1;
            }
        } else {
            // Bare value — rare in our output, parse to whitespace.
            let v0 = i;
            while i < bytes.len() && !bytes[i].is_ascii_whitespace() && bytes[i] != b'>' {
                i += 1;
            }
            out.push((name, tag[v0..i].to_string()));
        }
    }
    Attrs(out)
}

fn unescape_xml(s: &str) -> String {
    // Cheap pass — only the entities our writer emits ever appear.
    if !s.contains('&') {
        return s.to_string();
    }
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
}

fn parse_color(raw: &str) -> Option<[u8; 3]> {
    let s = raw.trim();
    if s.eq_ignore_ascii_case("none") {
        return None;
    }
    if let Some(hex) = s.strip_prefix('#') {
        return parse_hex(hex);
    }
    if s.eq_ignore_ascii_case("black") {
        return Some([0, 0, 0]);
    }
    if s.eq_ignore_ascii_case("white") {
        return Some([255, 255, 255]);
    }
    if let Some(rest) = s.strip_prefix("rgb(") {
        let nums: Vec<u8> = rest
            .trim_end_matches(')')
            .split(',')
            .filter_map(|c| c.trim().parse::<u32>().ok())
            .map(|n| n.min(255) as u8)
            .collect();
        if nums.len() == 3 {
            return Some([nums[0], nums[1], nums[2]]);
        }
    }
    None
}

fn parse_hex(hex: &str) -> Option<[u8; 3]> {
    let s = hex.trim();
    match s.len() {
        3 => {
            let r = u8::from_str_radix(&s[0..1], 16).ok()?;
            let g = u8::from_str_radix(&s[1..2], 16).ok()?;
            let b = u8::from_str_radix(&s[2..3], 16).ok()?;
            Some([r * 17, g * 17, b * 17])
        }
        6 => {
            let r = u8::from_str_radix(&s[0..2], 16).ok()?;
            let g = u8::from_str_radix(&s[2..4], 16).ok()?;
            let b = u8::from_str_radix(&s[4..6], 16).ok()?;
            Some([r, g, b])
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80" width="100" height="80"><path d="M0 0 L10 0 L10 10 Z" fill="#FF0000"/><path d="M20 20 C25 20 30 25 30 30 Z" fill="#00FF00"/></svg>"##;

    #[test]
    fn parses_root_and_paths() {
        let doc = parse(SAMPLE);
        assert_eq!(doc.width, 100.0);
        assert_eq!(doc.height, 80.0);
        assert_eq!(doc.paths.len(), 2);
        assert_eq!(doc.paths[0].fill, Some([255, 0, 0]));
        assert_eq!(doc.paths[1].fill, Some([0, 255, 0]));
    }

    #[test]
    fn no_fill_when_none() {
        let svg = r##"<svg viewBox="0 0 10 10"><path d="M0 0 L1 1" fill="none"/></svg>"##;
        let doc = parse(svg);
        assert!(doc.paths[0].fill.is_none());
    }
}
