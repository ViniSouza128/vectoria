//! Vector-document operations for Remove Background and any future
//! editor pass over a fully-traced SVG.
//!
//! The SVG produced upstream (`core::tracing::vectorize*`) is the only
//! shape this module needs to understand: a single `<svg>` root with
//! `viewBox`, followed by self-closing `<path d="…" fill="#RRGGBB"/>`
//! children in document order. That regularity lets us:
//!   - identify paths by their **document-order index** (PathId = u32)
//!   - hit-test / area-measure via `kurbo::BezPath`
//!   - rewrite the document by reassembling kept paths verbatim
//!
//! Migration to a richer SVG (groups, gradients, transforms) lands when
//! the Vector Editor (Phase 4) introduces them; until then the linear
//! list is sufficient.

use kurbo::{BezPath, Point, Shape};
use serde::Serialize;
use std::collections::HashSet;

pub type PathId = u32;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PathInfo {
    pub id: PathId,
    pub d: String,
    pub fill: String,
    pub area: f64,
}

struct Extracted {
    /// Verbatim `<path …/>` substring (re-emitted on rewrite).
    original: String,
    d: String,
    fill: String,
}

fn extract_paths(svg: &str) -> Vec<Extracted> {
    let mut out = Vec::new();
    let bytes = svg.as_bytes();
    let mut i = 0;
    while i + 5 <= bytes.len() {
        if &bytes[i..i + 5] != b"<path" {
            i += 1;
            continue;
        }
        if let Some(rel) = bytes[i..].windows(2).position(|w| w == b"/>") {
            let tag_end = i + rel + 2;
            let tag = &svg[i..tag_end];
            let d = attr(tag, "d").unwrap_or_default();
            let fill = attr(tag, "fill").unwrap_or_default();
            out.push(Extracted {
                original: tag.to_string(),
                d,
                fill,
            });
            i = tag_end;
        } else {
            break;
        }
    }
    out
}

fn attr(tag: &str, name: &str) -> Option<String> {
    let needle = format!(" {name}=\"");
    let start = tag.find(&needle)? + needle.len();
    let rest = &tag[start..];
    let end = rest.find('"')?;
    Some(rest[..end].to_string())
}

fn extract_viewbox(svg: &str) -> Option<(u32, u32)> {
    let key = "viewBox=\"";
    let start = svg.find(key)? + key.len();
    let rest = &svg[start..];
    let end = rest.find('"')?;
    let parts: Vec<&str> = rest[..end].split_whitespace().collect();
    if parts.len() < 4 {
        return None;
    }
    let w: u32 = parts.get(2)?.parse().ok()?;
    let h: u32 = parts.get(3)?.parse().ok()?;
    Some((w, h))
}

/// Catalogue every path in the SVG with its precomputed area
/// (`abs` of the signed `BezPath::area`).
pub fn list_paths(svg: &str) -> Vec<PathInfo> {
    extract_paths(svg)
        .into_iter()
        .enumerate()
        .map(|(i, p)| {
            let area = BezPath::from_svg(&p.d).map(|b| b.area().abs()).unwrap_or(0.0);
            PathInfo {
                id: i as PathId,
                d: p.d,
                fill: p.fill,
                area,
            }
        })
        .collect()
}

/// Top-most path at the given pixel. Iterates in reverse z-order
/// (last in the document = drawn on top).
pub fn hit_test(svg: &str, x: f64, y: f64) -> Option<PathId> {
    let paths = extract_paths(svg);
    let p = Point::new(x, y);
    for i in (0..paths.len()).rev() {
        let entry = &paths[i];
        let Ok(bez) = BezPath::from_svg(&entry.d) else {
            continue;
        };
        // Bounding box first (cheap) before the proper winding test.
        let bbox = bez.bounding_box();
        if p.x < bbox.x0 || p.x > bbox.x1 || p.y < bbox.y0 || p.y > bbox.y1 {
            continue;
        }
        if bez.winding(p) != 0 {
            return Some(i as PathId);
        }
    }
    None
}

/// Every path whose `fill` matches `hex` (case-insensitive, with or
/// without a leading `#`).
pub fn paths_by_color(svg: &str, hex: &str) -> Vec<PathId> {
    let target = normalise_hex(hex);
    extract_paths(svg)
        .iter()
        .enumerate()
        .filter_map(|(i, p)| {
            if normalise_hex(&p.fill) == target {
                Some(i as PathId)
            } else {
                None
            }
        })
        .collect()
}

fn normalise_hex(s: &str) -> String {
    s.trim().trim_start_matches('#').to_ascii_uppercase()
}

/// Paths whose absolute signed area (in pixel² of the SVG viewBox) is
/// below `threshold_px2`. The signed-area approach naturally handles
/// holes: a path that's mostly subtracted from a larger shape returns
/// a small absolute value.
pub fn paths_smaller_than(svg: &str, threshold_px2: f64) -> Vec<PathId> {
    if threshold_px2 <= 0.0 {
        return Vec::new();
    }
    extract_paths(svg)
        .iter()
        .enumerate()
        .filter_map(|(i, p)| {
            let area = BezPath::from_svg(&p.d).map(|b| b.area().abs()).unwrap_or(0.0);
            if area > 0.0 && area < threshold_px2 {
                Some(i as PathId)
            } else {
                None
            }
        })
        .collect()
}

/// Rewrite the SVG, dropping every path listed in `ids` and keeping
/// the rest verbatim. The root `<svg …>` is reissued so we don't carry
/// over the original's exact byte layout (which could include stale
/// `width="…"`).
pub fn remove_paths(svg: &str, ids: &[PathId]) -> String {
    let paths = extract_paths(svg);
    let dropped: HashSet<PathId> = ids.iter().copied().collect();
    let (w, h) = extract_viewbox(svg).unwrap_or((1024, 1024));
    let mut out = String::with_capacity(svg.len());
    out.push_str(&format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">"#
    ));
    for (i, p) in paths.iter().enumerate() {
        if dropped.contains(&(i as PathId)) {
            continue;
        }
        out.push_str(&p.original);
    }
    out.push_str("</svg>");
    out
}

