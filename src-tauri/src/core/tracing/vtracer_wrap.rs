//! Thin shim around vtracer to trace a binary mask into polyline subpaths.
//!
//! We don't use vtracer's spline/curve output because the upper-level
//! pipeline (see `smoothing.rs`) re-applies our own RDP + Schneider so
//! the smoothness slider can be controlled end-to-end without depending
//! on vtracer's specific tolerance scheme.

use crate::error::{AppError, AppResult};
use kurbo::{BezPath, PathEl, Point};
use visioncortex::PathSimplifyMode;
use vtracer::{ColorImage, ColorMode, Config, Hierarchical};

/// Trace the pixels where `labels[i] == target` and return a vector of
/// subpaths (one polyline per closed contour). Coordinates are in image
/// pixel units; first and last point of each subpath are NOT duplicated.
pub fn trace_mask(
    labels: &[u8],
    w: u32,
    h: u32,
    target: u8,
    filter_speckle: usize,
) -> AppResult<Vec<Vec<Point>>> {
    let n = (w as usize) * (h as usize);
    if labels.len() != n {
        return Err(AppError::Internal(format!(
            "labels.len() {} != w*h {}",
            labels.len(),
            n
        )));
    }

    let mut any = false;
    let mut pixels = Vec::with_capacity(n * 4);
    for &l in labels {
        if l == target {
            any = true;
            pixels.extend_from_slice(&[0, 0, 0, 255]);
        } else {
            pixels.extend_from_slice(&[255, 255, 255, 255]);
        }
    }
    if !any {
        return Ok(Vec::new());
    }

    let img = ColorImage {
        pixels,
        width: w as usize,
        height: h as usize,
    };
    let config = Config {
        color_mode: ColorMode::Binary,
        hierarchical: Hierarchical::Stacked,
        filter_speckle,
        color_precision: 6,
        layer_difference: 16,
        mode: PathSimplifyMode::Polygon,
        corner_threshold: 60,
        length_threshold: 4.0,
        max_iterations: 10,
        splice_threshold: 45,
        path_precision: Some(2),
    };

    let svg = vtracer::convert(img, config)
        .map_err(|e| AppError::Internal(format!("vtracer: {e}")))?;
    let svg_str = svg.to_string();

    let mut subpaths: Vec<Vec<Point>> = Vec::new();
    for d in extract_d_attrs(&svg_str) {
        if let Ok(bez) = BezPath::from_svg(&d) {
            let mut current: Vec<Point> = Vec::new();
            for el in bez.elements() {
                match el {
                    PathEl::MoveTo(p) => {
                        if current.len() >= 3 {
                            subpaths.push(std::mem::take(&mut current));
                        }
                        current.clear();
                        current.push(*p);
                    }
                    PathEl::LineTo(p) => {
                        current.push(*p);
                    }
                    PathEl::ClosePath => {
                        if current.len() >= 3 {
                            subpaths.push(std::mem::take(&mut current));
                        }
                    }
                    _ => {}
                }
            }
            if current.len() >= 3 {
                subpaths.push(current);
            }
        }
    }
    Ok(subpaths)
}

/// Extract every `d="…"` attribute value from a (well-formed) SVG string.
/// vtracer's output is consistent enough that a tiny scanner beats pulling
/// in a full XML parser.
fn extract_d_attrs(svg: &str) -> Vec<String> {
    let mut out = Vec::new();
    let bytes = svg.as_bytes();
    let needle = b" d=\"";
    let mut i = 0;
    while i + needle.len() < bytes.len() {
        if &bytes[i..i + needle.len()] == needle {
            let start = i + needle.len();
            if let Some(rel_end) = svg[start..].find('"') {
                out.push(svg[start..start + rel_end].to_string());
                i = start + rel_end + 1;
                continue;
            }
        }
        i += 1;
    }
    out
}
