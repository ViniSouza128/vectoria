//! Region-map run-length encoding.
//!
//! On-disk and on-the-wire format: a flat sequence of (label, run) pairs
//! where each field is `u32` little-endian. Total length = 8 × pairs.
//! Endian-neutral by construction.
//!
//! `label` in this format is the palette index (cast to u32) — connected
//! component ids are recomputed on demand by callers that need them.

pub fn encode(labels: &[u8]) -> Vec<u8> {
    if labels.is_empty() {
        return Vec::new();
    }
    let mut out: Vec<u8> = Vec::with_capacity(labels.len() / 4);
    let mut cur = labels[0] as u32;
    let mut run: u32 = 1;
    for &l in &labels[1..] {
        let l = l as u32;
        if l == cur {
            run += 1;
        } else {
            out.extend_from_slice(&cur.to_le_bytes());
            out.extend_from_slice(&run.to_le_bytes());
            cur = l;
            run = 1;
        }
    }
    out.extend_from_slice(&cur.to_le_bytes());
    out.extend_from_slice(&run.to_le_bytes());
    out
}

#[allow(dead_code)]
pub fn decode(rle: &[u8]) -> Vec<u32> {
    let mut out: Vec<u32> = Vec::new();
    let mut off = 0;
    while off + 8 <= rle.len() {
        let label = u32::from_le_bytes([rle[off], rle[off + 1], rle[off + 2], rle[off + 3]]);
        let run = u32::from_le_bytes([rle[off + 4], rle[off + 5], rle[off + 6], rle[off + 7]]);
        for _ in 0..run {
            out.push(label);
        }
        off += 8;
    }
    out
}
