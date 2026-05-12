//! Anti-aliasing artifact rejection.
//!
//! After `region_growing::cc_4conn`, many tiny components appear along
//! colour boundaries where the source bitmap has a few interpolated
//! pixels (jaggies / sub-pixel anti-aliasing). They aren't real regions;
//! they're scan noise. This pass relabels them to the dominant neighbour.

// BTreeMap keeps neighbour-label iteration deterministic so the
// `max_by_key` tie-break is stable across runs / OSs / toolchains.
// HashMap with the default `RandomState` would silently produce
// different palettes for ambiguous boundary regions.
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy)]
pub enum AaMode {
    None,
    Moderate,
    Aggressive,
}

impl AaMode {
    pub fn parse(s: &str) -> Self {
        match s.to_ascii_lowercase().as_str() {
            "aggressive" => Self::Aggressive,
            "none" => Self::None,
            _ => Self::Moderate,
        }
    }
}

/// Reassign tiny components to the palette label of their dominant
/// (largest-shared-border) neighbour.
///
///   - `None`       : skip
///   - `Moderate`   : reassign only when the region has ≥ 2 distinct neighbour
///                    labels — i.e. it sits on a boundary
///   - `Aggressive` : reassign any region smaller than `2 × min_pixels`,
///                    regardless of neighbour topology
///
/// Mutates `labels` in place.
pub fn apply(
    labels: &mut [u8],
    cc: &[u32],
    cc_count: u32,
    w: u32,
    h: u32,
    mode: AaMode,
    min_pixels: u32,
) {
    if matches!(mode, AaMode::None) || cc_count == 0 {
        return;
    }

    let (effective_min, require_two_neighbors) = match mode {
        AaMode::Moderate => (min_pixels, true),
        AaMode::Aggressive => (min_pixels.saturating_mul(2).max(1), false),
        AaMode::None => return,
    };

    let w = w as usize;
    let h = h as usize;

    let mut sizes = vec![0u32; cc_count as usize];
    for &id in cc {
        sizes[id as usize] += 1;
    }

    // Per-region neighbour palette-label histogram. Only built for regions
    // that actually need reassignment to keep memory in check.
    let mut neighbours: Vec<BTreeMap<u8, u32>> = vec![BTreeMap::new(); cc_count as usize];

    for y in 0..h {
        for x in 0..w {
            let i = y * w + x;
            let my_cc = cc[i];
            if sizes[my_cc as usize] >= effective_min {
                continue;
            }
            let my_lbl = labels[i];
            let map = &mut neighbours[my_cc as usize];
            if x > 0 {
                let j = i - 1;
                if labels[j] != my_lbl {
                    *map.entry(labels[j]).or_insert(0) += 1;
                }
            }
            if x + 1 < w {
                let j = i + 1;
                if labels[j] != my_lbl {
                    *map.entry(labels[j]).or_insert(0) += 1;
                }
            }
            if y > 0 {
                let j = i - w;
                if labels[j] != my_lbl {
                    *map.entry(labels[j]).or_insert(0) += 1;
                }
            }
            if y + 1 < h {
                let j = i + w;
                if labels[j] != my_lbl {
                    *map.entry(labels[j]).or_insert(0) += 1;
                }
            }
        }
    }

    let mut reassign: Vec<Option<u8>> = vec![None; cc_count as usize];
    for (r, n) in neighbours.iter().enumerate() {
        if n.is_empty() {
            continue;
        }
        if require_two_neighbors && n.len() < 2 {
            continue;
        }
        if let Some((&lbl, _)) = n.iter().max_by_key(|(_, c)| *c) {
            reassign[r] = Some(lbl);
        }
    }

    for i in 0..labels.len() {
        if let Some(new_lbl) = reassign[cc[i] as usize] {
            labels[i] = new_lbl;
        }
    }
}
