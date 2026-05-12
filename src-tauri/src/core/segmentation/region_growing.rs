//! Per-pixel palette assignment + 4-connected component labelling.

use crate::core::palette::PaletteEntry;
use palette::{IntoColor, Lab, Srgb};
use rayon::prelude::*;

const TRANSPARENT_ALPHA: u8 = 16;

/// Sentinel palette index used for fully-transparent pixels. We cap k at 32,
/// so 255 is safely outside the range.
pub const TRANSPARENT: u8 = 255;

#[inline]
fn rgb_to_lab(r: u8, g: u8, b: u8) -> [f32; 3] {
    let srgb = Srgb::new(r as f32 / 255.0, g as f32 / 255.0, b as f32 / 255.0);
    let lab: Lab = srgb.into_color();
    [lab.l, lab.a, lab.b]
}

#[inline]
fn dist_sq(a: [f32; 3], b: [f32; 3]) -> f32 {
    let dl = a[0] - b[0];
    let da = a[1] - b[1];
    let db = a[2] - b[2];
    dl * dl + da * da + db * db
}

/// Assign each pixel to the nearest palette colour in Lab.
///
/// Returns:
///   - `labels`: palette index per pixel (`TRANSPARENT` for fully transparent)
///   - `gap_u8`: confidence proxy — `runner_up_distance - winner_distance`,
///     clamped to a fixed 40-Lab cap and mapped to [0, 255]. 0 = ambiguous
///     (likely a boundary), 255 = highly confident.
pub fn assign_palette(rgba: &[u8], palette: &[PaletteEntry]) -> (Vec<u8>, Vec<u8>) {
    let n = rgba.len() / 4;
    let pal_lab: Vec<[f32; 3]> = palette.iter().map(|p| p.lab).collect();

    let mut labels = vec![0u8; n];
    let mut gaps = vec![0u8; n];

    labels
        .par_iter_mut()
        .zip(gaps.par_iter_mut())
        .enumerate()
        .for_each(|(i, (lbl, gap))| {
            let p = i * 4;
            let a = rgba[p + 3];
            if a < TRANSPARENT_ALPHA {
                *lbl = TRANSPARENT;
                *gap = 0;
                return;
            }
            let lab = rgb_to_lab(rgba[p], rgba[p + 1], rgba[p + 2]);
            let mut best = 0u8;
            let mut best_d = f32::INFINITY;
            let mut second_d = f32::INFINITY;
            for (idx, c) in pal_lab.iter().enumerate() {
                let d = dist_sq(lab, *c);
                if d < best_d {
                    second_d = best_d;
                    best_d = d;
                    best = idx as u8;
                } else if d < second_d {
                    second_d = d;
                }
            }
            *lbl = best;
            let g = (second_d.sqrt() - best_d.sqrt()).max(0.0);
            *gap = ((g / 40.0).min(1.0) * 255.0) as u8;
        });

    (labels, gaps)
}

#[inline]
fn find(parent: &mut [u32], mut x: u32) -> u32 {
    while parent[x as usize] != x {
        let p = parent[x as usize];
        parent[x as usize] = parent[p as usize];
        x = parent[x as usize];
    }
    x
}

/// Two-pass union-find 4-connected component labelling.
///
/// Returns `(cc_labels, count)` where `cc_labels[i]` is the connected
/// component id of pixel `i`, ids are consecutive starting from 0, and
/// `count` is the total number of components.
pub fn cc_4conn(labels: &[u8], w: u32, h: u32) -> (Vec<u32>, u32) {
    let w = w as usize;
    let h = h as usize;
    let n = w * h;
    let mut cc = vec![0u32; n];
    let mut parent: Vec<u32> = Vec::with_capacity(n / 4);

    for y in 0..h {
        for x in 0..w {
            let i = y * w + x;
            let cur = labels[i];
            let up_match = y > 0 && labels[i - w] == cur;
            let left_match = x > 0 && labels[i - 1] == cur;
            cc[i] = match (up_match, left_match) {
                (false, false) => {
                    let id = parent.len() as u32;
                    parent.push(id);
                    id
                }
                (true, false) => find(&mut parent, cc[i - w]),
                (false, true) => find(&mut parent, cc[i - 1]),
                (true, true) => {
                    let ru = find(&mut parent, cc[i - w]);
                    let rl = find(&mut parent, cc[i - 1]);
                    if ru != rl {
                        let (lo, hi) = (ru.min(rl), ru.max(rl));
                        parent[hi as usize] = lo;
                    }
                    find(&mut parent, ru)
                }
            };
        }
    }

    // Flatten roots → consecutive ids.
    let mut remap: Vec<u32> = vec![u32::MAX; parent.len()];
    let mut next_id = 0u32;
    for v in cc.iter_mut() {
        let r = find(&mut parent, *v);
        let id = remap[r as usize];
        if id == u32::MAX {
            remap[r as usize] = next_id;
            *v = next_id;
            next_id += 1;
        } else {
            *v = id;
        }
    }

    (cc, next_id)
}
