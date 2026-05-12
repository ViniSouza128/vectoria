//! Top-level smoothing pipeline:  vtracer Polygon → RDP → Schneider.
//!
//! Slider mapping (see `docs/DECISIONS.md` for rationale):
//!   - Smoothness (0..12)         → Schneider error tolerance 0.5..7.7 px
//!   - Number of Nodes (0..4)     → RDP epsilon 4.0..0.4 px (inverse)
//!   - Detect Sharp Corners       → split before fitting at angles < 60°
//!   - Use AA Engine              → vtracer filter_speckle 4 vs 0

use crate::core::palette::PaletteEntry;
use crate::core::tracing::{rdp, schneider, vtracer_wrap};
use crate::error::AppResult;
use kurbo::{CubicBez, Point};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SmoothingConfig {
    pub smoothness: u32,
    pub num_nodes: u32,
    pub detect_corners: bool,
    pub use_aa: bool,
}

#[derive(Debug)]
pub struct VectorizeOutput {
    pub svg: String,
    pub anchor_count: usize,
    pub path_count: usize,
}

fn tolerances(cfg: SmoothingConfig) -> (f64, f64, usize) {
    let rdp_eps = (4.0 - (cfg.num_nodes as f64) * 0.9).max(0.4);
    let schneider_tol = 0.5 + (cfg.smoothness as f64) * 0.6;
    let speckle = if cfg.use_aa { 4 } else { 0 };
    (rdp_eps, schneider_tol, speckle)
}

pub fn vectorize<F: Fn(u32, &str)>(
    labels: &[u8],
    w: u32,
    h: u32,
    palette: &[PaletteEntry],
    cfg: SmoothingConfig,
    progress: F,
) -> AppResult<VectorizeOutput> {
    let (rdp_eps, schneider_tol, speckle) = tolerances(cfg);

    let mut path_blocks: Vec<(u8, String)> = Vec::new();
    let mut total_anchors = 0usize;
    let total_colors = palette.len().max(1);

    for (k, _entry) in palette.iter().enumerate() {
        progress(((k as u32) * 90) / total_colors as u32, "Tracing");
        let subpaths = vtracer_wrap::trace_mask(labels, w, h, k as u8, speckle)?;
        if subpaths.is_empty() {
            continue;
        }
        let d = trace_subpaths_to_d(subpaths, rdp_eps, schneider_tol, cfg.detect_corners, &mut total_anchors);
        if !d.is_empty() {
            path_blocks.push((k as u8, d));
        }
    }

    progress(95, "Assembling SVG");
    path_blocks.sort_by_key(|(k, _)| *k);
    let svg = assemble_svg(w, h, &path_blocks, palette);
    progress(100, "Done");
    Ok(VectorizeOutput {
        svg,
        anchor_count: total_anchors,
        path_count: path_blocks.len(),
    })
}

/// Re-trace a single connected region with custom smoothing params.
/// `region_id` is any pixel index that belongs to the region; the
/// region's full extent is recovered by a 4-connected flood from there.
/// Returns just the `<path …/>` element (or an empty string if nothing
/// to draw), so the frontend can splice it into a stale full SVG.
pub fn vectorize_region(
    labels: &[u8],
    w: u32,
    h: u32,
    palette: &[PaletteEntry],
    region_id: u32,
    cfg: SmoothingConfig,
) -> AppResult<String> {
    let cells = flood_region(labels, w, h, region_id);
    if cells.is_empty() {
        return Ok(String::new());
    }
    let seed_label = labels[region_id as usize];
    let (rdp_eps, schneider_tol, speckle) = tolerances(cfg);

    let mut mask = vec![0u8; labels.len()];
    for &i in &cells {
        mask[i as usize] = 1;
    }
    let subpaths = vtracer_wrap::trace_mask(&mask, w, h, 1, speckle)?;
    let mut anchors = 0;
    let d = trace_subpaths_to_d(subpaths, rdp_eps, schneider_tol, cfg.detect_corners, &mut anchors);
    if d.is_empty() {
        return Ok(String::new());
    }
    let (r, g, b) = palette
        .get(seed_label as usize)
        .map(|e| (e.rgb[0], e.rgb[1], e.rgb[2]))
        .unwrap_or((0, 0, 0));
    Ok(format!(
        r##"<path d="{d}" fill="#{r:02X}{g:02X}{b:02X}" data-region="{region_id}"/>"##
    ))
}

/// Full vectorize with per-region smoothing overrides.
///   - For every region listed in `overrides`, retrace JUST that region
///     with its custom config and emit an individual `<path>`.
///   - For every other pixel, fall back to the per-palette-colour pass
///     using `defaults` — but the per-colour mask EXCLUDES overridden
///     pixels so we don't double-draw them.
pub fn vectorize_with_overrides(
    labels: &[u8],
    w: u32,
    h: u32,
    palette: &[PaletteEntry],
    defaults: SmoothingConfig,
    overrides: &HashMap<u32, SmoothingConfig>,
) -> AppResult<VectorizeOutput> {
    let mut blocked = vec![false; labels.len()];
    let mut override_regions: Vec<(u32, Vec<u32>, SmoothingConfig)> = Vec::new();
    for (&rid, cfg) in overrides {
        let cells = flood_region(labels, w, h, rid);
        for &c in &cells {
            blocked[c as usize] = true;
        }
        override_regions.push((rid, cells, *cfg));
    }

    let (def_rdp, def_sch, def_speckle) = tolerances(defaults);
    let mut path_blocks: Vec<(u8, String, u32)> = Vec::new();
    let mut total_anchors = 0usize;

    for (k, _) in palette.iter().enumerate() {
        let mut mask = vec![0u8; labels.len()];
        let mut any = false;
        for (i, &lbl) in labels.iter().enumerate() {
            if lbl == k as u8 && !blocked[i] {
                mask[i] = 1;
                any = true;
            }
        }
        if !any {
            continue;
        }
        let subpaths = vtracer_wrap::trace_mask(&mask, w, h, 1, def_speckle)?;
        let d = trace_subpaths_to_d(subpaths, def_rdp, def_sch, defaults.detect_corners, &mut total_anchors);
        if !d.is_empty() {
            path_blocks.push((k as u8, d, u32::MAX));
        }
    }

    for (rid, cells, cfg) in override_regions {
        if cells.is_empty() {
            continue;
        }
        let mut mask = vec![0u8; labels.len()];
        for &c in &cells {
            mask[c as usize] = 1;
        }
        let (rdp_eps, schneider_tol, speckle) = tolerances(cfg);
        let subpaths = vtracer_wrap::trace_mask(&mask, w, h, 1, speckle)?;
        let d = trace_subpaths_to_d(subpaths, rdp_eps, schneider_tol, cfg.detect_corners, &mut total_anchors);
        if !d.is_empty() {
            let label_k = labels[rid as usize];
            path_blocks.push((label_k, d, rid));
        }
    }

    // z-order: palette index ascending, default paths before overrides at the same index.
    path_blocks.sort_by_key(|(k, _, rid)| (*k, *rid));

    let svg = assemble_svg_tagged(w, h, &path_blocks, palette);
    Ok(VectorizeOutput {
        svg,
        anchor_count: total_anchors,
        path_count: path_blocks.len(),
    })
}

/// 4-connected flood from `seed_idx`, staying within the seed's palette
/// label. Returns the packed pixel indices of the discovered region.
pub fn flood_region(labels: &[u8], w: u32, h: u32, seed_idx: u32) -> Vec<u32> {
    let n = labels.len();
    let si = seed_idx as usize;
    if si >= n {
        return Vec::new();
    }
    let target = labels[si];
    let w_us = w as usize;
    let _ = h;
    let mut visited = vec![false; n];
    let mut stack: Vec<usize> = Vec::with_capacity(64);
    stack.push(si);
    visited[si] = true;
    let mut out = Vec::new();
    while let Some(i) = stack.pop() {
        if labels[i] != target {
            continue;
        }
        out.push(i as u32);
        let x = i % w_us;
        if x > 0 && !visited[i - 1] {
            visited[i - 1] = true;
            stack.push(i - 1);
        }
        if x + 1 < w_us && !visited[i + 1] {
            visited[i + 1] = true;
            stack.push(i + 1);
        }
        if i >= w_us && !visited[i - w_us] {
            visited[i - w_us] = true;
            stack.push(i - w_us);
        }
        if i + w_us < n && !visited[i + w_us] {
            visited[i + w_us] = true;
            stack.push(i + w_us);
        }
    }
    out
}

/// Find the canonical region id for the click at `(x, y)`. We return
/// the *smallest* packed pixel index in the connected component so the
/// id stays stable no matter where the user clicks inside the region.
pub fn canonical_region_id(labels: &[u8], w: u32, h: u32, x: u32, y: u32) -> Option<u32> {
    if x >= w || y >= h {
        return None;
    }
    let seed = y * w + x;
    let cells = flood_region(labels, w, h, seed);
    cells.into_iter().min()
}

fn trace_subpaths_to_d(
    subpaths: Vec<Vec<Point>>,
    rdp_eps: f64,
    schneider_tol: f64,
    detect_corners: bool,
    total_anchors: &mut usize,
) -> String {
    let mut d = String::new();
    for sub in subpaths {
        if sub.len() < 3 {
            continue;
        }
        let simplified = rdp::simplify(&sub, rdp_eps);
        if simplified.len() < 2 {
            continue;
        }
        let beziers = schneider::fit(&simplified, schneider_tol, detect_corners);
        if beziers.is_empty() {
            continue;
        }
        append_subpath(&mut d, &beziers);
        *total_anchors += beziers.len() + 1;
    }
    d
}

fn append_subpath(d: &mut String, beziers: &[CubicBez]) {
    if beziers.is_empty() {
        return;
    }
    let start: Point = beziers[0].p0;
    d.push_str(&format!("M{:.2} {:.2}", start.x, start.y));
    for b in beziers {
        d.push_str(&format!(
            " C{:.2} {:.2} {:.2} {:.2} {:.2} {:.2}",
            b.p1.x, b.p1.y, b.p2.x, b.p2.y, b.p3.x, b.p3.y
        ));
    }
    d.push('Z');
}

fn assemble_svg(w: u32, h: u32, blocks: &[(u8, String)], palette: &[PaletteEntry]) -> String {
    let mut out = String::with_capacity(blocks.iter().map(|(_, d)| d.len()).sum::<usize>() + 256);
    out.push_str(&format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">"#
    ));
    for (k, d) in blocks {
        let entry = palette.get(*k as usize);
        let (r, g, b) = entry.map(|e| (e.rgb[0], e.rgb[1], e.rgb[2])).unwrap_or((0, 0, 0));
        out.push_str(&format!(
            r##"<path d="{d}" fill="#{r:02X}{g:02X}{b:02X}"/>"##
        ));
    }
    out.push_str("</svg>");
    out
}

fn assemble_svg_tagged(
    w: u32,
    h: u32,
    blocks: &[(u8, String, u32)],
    palette: &[PaletteEntry],
) -> String {
    let mut out = String::with_capacity(blocks.iter().map(|(_, d, _)| d.len()).sum::<usize>() + 256);
    out.push_str(&format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">"#
    ));
    for (k, d, region_id) in blocks {
        let entry = palette.get(*k as usize);
        let (r, g, b) = entry.map(|e| (e.rgb[0], e.rgb[1], e.rgb[2])).unwrap_or((0, 0, 0));
        if *region_id == u32::MAX {
            out.push_str(&format!(
                r##"<path d="{d}" fill="#{r:02X}{g:02X}{b:02X}"/>"##
            ));
        } else {
            out.push_str(&format!(
                r##"<path d="{d}" fill="#{r:02X}{g:02X}{b:02X}" data-region="{region_id}"/>"##
            ));
        }
    }
    out.push_str("</svg>");
    out
}
