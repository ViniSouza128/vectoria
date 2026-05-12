//! K-means color quantization in CIE Lab space.
//!
//! Custom Lloyd's loop because:
//!   - we need to honour *locked* centroids (user-fixed colours)
//!   - we use sample weights derived from a Lab histogram so that
//!     `Sensitivity::High` can favour rare colours over common ones
//!
//! See `docs/DECISIONS.md#011` for why linfa-clustering wasn't a fit.

use crate::error::{AppError, AppResult};
use palette::{IntoColor, Lab, Srgb};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum ColorKind {
    #[default]
    Solid,
    Transparent,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaletteEntry {
    pub rgb: [u8; 3],
    pub lab: [f32; 3],
    pub locked: bool,
    pub name: Option<String>,
    /// Defaults to `Solid` so .vmproj files written before E09 still
    /// deserialise cleanly.
    #[serde(default)]
    pub kind: ColorKind,
}

#[derive(Debug, Clone, Copy)]
pub enum Sensitivity {
    Low,
    Medium,
    High,
}

impl Sensitivity {
    pub fn parse(s: &str) -> Self {
        match s.to_ascii_lowercase().as_str() {
            "low" => Self::Low,
            "high" => Self::High,
            _ => Self::Medium,
        }
    }

    /// Exponent applied to bucket counts when forming sample weights.
    ///   Low  = raw counts → dominant colours win.
    ///   High = near-equal weights → rare colours survive.
    fn weight_exponent(self) -> f32 {
        match self {
            Self::Low => 1.0,
            Self::Medium => 0.5,
            Self::High => 0.15,
        }
    }
}

const BUCKET_DIM: usize = 16;
const N_BUCKETS: usize = BUCKET_DIM * BUCKET_DIM * BUCKET_DIM;
const MAX_ITER: usize = 50;
const TOL: f32 = 1e-3;

#[inline]
fn rgb_to_lab(r: u8, g: u8, b: u8) -> [f32; 3] {
    let srgb = Srgb::new(r as f32 / 255.0, g as f32 / 255.0, b as f32 / 255.0);
    let lab: Lab = srgb.into_color();
    [lab.l, lab.a, lab.b]
}

fn lab_to_rgb(lab: [f32; 3]) -> [u8; 3] {
    let l = Lab::new(lab[0], lab[1], lab[2]);
    let srgb: Srgb = l.into_color();
    [
        (srgb.red.clamp(0.0, 1.0) * 255.0).round() as u8,
        (srgb.green.clamp(0.0, 1.0) * 255.0).round() as u8,
        (srgb.blue.clamp(0.0, 1.0) * 255.0).round() as u8,
    ]
}

#[inline]
fn dist_sq(a: [f32; 3], b: [f32; 3]) -> f32 {
    let dl = a[0] - b[0];
    let da = a[1] - b[1];
    let db = a[2] - b[2];
    dl * dl + da * da + db * db
}

#[inline]
fn bucket_index(lab: [f32; 3]) -> usize {
    let lq = ((lab[0] / 100.0).clamp(0.0, 0.9999) * BUCKET_DIM as f32) as usize;
    let aq = (((lab[1] + 128.0) / 256.0).clamp(0.0, 0.9999) * BUCKET_DIM as f32) as usize;
    let bq = (((lab[2] + 128.0) / 256.0).clamp(0.0, 0.9999) * BUCKET_DIM as f32) as usize;
    (lq * BUCKET_DIM + aq) * BUCKET_DIM + bq
}

#[derive(Clone)]
struct WeightedSample {
    lab: [f32; 3],
    weight: f32,
}

fn decode_rgba(bytes: &[u8]) -> AppResult<image::RgbaImage> {
    Ok(image::load_from_memory(bytes)?.to_rgba8())
}

/// Build the down-sampled, weighted sample set used by k-means.
///
/// Pixels are bucketed into a 16³ Lab grid (≤ 4096 buckets ≪ 64 K target,
/// but covers the perceptual space densely enough). Each non-empty bucket
/// contributes one sample whose Lab is the mean of pixels falling in it,
/// and whose weight is `count^exponent(sensitivity)`.
fn build_samples(img: &image::RgbaImage, sensitivity: Sensitivity) -> Vec<WeightedSample> {
    // Sequential bucket build — f32 summation order is part of the
    // observable output (palette index permutation cascades through
    // every downstream stage), so we can't let rayon shuffle it. The
    // cost is bounded: 4096² ≈ 200 ms on a modern CPU, still inside
    // the 800 ms k-means budget for `quantize`.
    let pixels: &[u8] = img.as_raw();
    let n = pixels.len() / 4;
    let mut buckets = vec![(0u32, 0f32, 0f32, 0f32); N_BUCKETS];
    for i in 0..n {
        let p = i * 4;
        let a = pixels[p + 3];
        if a < 16 {
            continue;
        }
        let lab = rgb_to_lab(pixels[p], pixels[p + 1], pixels[p + 2]);
        let idx = bucket_index(lab);
        let e = &mut buckets[idx];
        e.0 += 1;
        e.1 += lab[0];
        e.2 += lab[1];
        e.3 += lab[2];
    }

    let exp = sensitivity.weight_exponent();
    buckets
        .into_iter()
        .filter(|b| b.0 > 0)
        .map(|(c, sl, sa, sb)| {
            let cf = c as f32;
            WeightedSample {
                lab: [sl / cf, sa / cf, sb / cf],
                weight: cf.powf(exp),
            }
        })
        .collect()
}

#[inline]
fn nearest(p: [f32; 3], centroids: &[[f32; 3]]) -> (usize, f32) {
    let mut best = 0usize;
    let mut best_d = f32::INFINITY;
    for (i, c) in centroids.iter().enumerate() {
        let d = dist_sq(p, *c);
        if d < best_d {
            best_d = d;
            best = i;
        }
    }
    (best, best_d)
}

/// Deterministic PRNG so palette suggestions are stable across reruns
/// of the same image+params. Splitmix64 is plenty for this use.
struct Rng(u64);
impl Rng {
    fn next_f32(&mut self) -> f32 {
        self.0 = self
            .0
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        let v = (self.0 >> 33) as u32;
        (v as f32) / (u32::MAX as f32)
    }
}

/// k-means++ init that respects pre-supplied (locked) centroids:
/// the first `fixed.len()` slots are those centroids verbatim; the
/// remaining `n_free` are picked via the standard D²-weighted scheme.
fn init_centroids(
    samples: &[WeightedSample],
    n_free: usize,
    fixed: &[[f32; 3]],
) -> Vec<[f32; 3]> {
    let mut centroids: Vec<[f32; 3]> = fixed.to_vec();
    let mut rng = Rng(0xC0FF_EEu64);

    if centroids.is_empty() && n_free > 0 && !samples.is_empty() {
        let total: f32 = samples.iter().map(|s| s.weight).sum();
        let mut t = rng.next_f32() * total;
        let mut pick = 0;
        for (i, s) in samples.iter().enumerate() {
            t -= s.weight;
            if t <= 0.0 {
                pick = i;
                break;
            }
        }
        centroids.push(samples[pick].lab);
    }

    while centroids.len() < fixed.len() + n_free {
        let dists: Vec<f32> = samples
            .par_iter()
            .map(|s| {
                let (_, d) = nearest(s.lab, &centroids);
                d * s.weight
            })
            .collect();
        let total: f32 = dists.iter().sum();
        if total <= 0.0 {
            let i = (centroids.len()) % samples.len();
            centroids.push(samples[i].lab);
            continue;
        }
        let mut t = rng.next_f32() * total;
        let mut pick = samples.len() - 1;
        for (i, d) in dists.iter().enumerate() {
            t -= *d;
            if t <= 0.0 {
                pick = i;
                break;
            }
        }
        centroids.push(samples[pick].lab);
    }

    centroids
}

/// Weighted Lloyd's update. Centroids 0..n_locked are held fixed.
fn lloyd(samples: &[WeightedSample], centroids: &mut [[f32; 3]], n_locked: usize) {
    let k = centroids.len();
    for _ in 0..MAX_ITER {
        let assignments: Vec<usize> = samples
            .par_iter()
            .map(|s| nearest(s.lab, centroids).0)
            .collect();

        let mut sums = vec![[0f32; 3]; k];
        let mut weights = vec![0f32; k];
        for (s, &a) in samples.iter().zip(assignments.iter()) {
            sums[a][0] += s.lab[0] * s.weight;
            sums[a][1] += s.lab[1] * s.weight;
            sums[a][2] += s.lab[2] * s.weight;
            weights[a] += s.weight;
        }

        let mut max_shift = 0f32;
        for i in n_locked..k {
            if weights[i] > 0.0 {
                let new_c = [
                    sums[i][0] / weights[i],
                    sums[i][1] / weights[i],
                    sums[i][2] / weights[i],
                ];
                let s = dist_sq(new_c, centroids[i]);
                if s > max_shift {
                    max_shift = s;
                }
                centroids[i] = new_c;
            }
        }

        if max_shift < TOL {
            break;
        }
    }
}

pub fn quantize(
    image_bytes: &[u8],
    k: usize,
    locked: &[PaletteEntry],
    sensitivity: Sensitivity,
) -> AppResult<Vec<PaletteEntry>> {
    if !(1..=32).contains(&k) {
        return Err(AppError::InvalidInput(format!(
            "k must be in 1..=32, got {k}"
        )));
    }
    if locked.len() > k {
        return Err(AppError::InvalidInput(format!(
            "locked.len() ({}) > k ({})",
            locked.len(),
            k
        )));
    }

    let img = decode_rgba(image_bytes)?;
    let samples = build_samples(&img, sensitivity);
    if samples.is_empty() {
        return Err(AppError::InvalidInput(
            "image has no opaque pixels".into(),
        ));
    }

    let fixed: Vec<[f32; 3]> = locked.iter().map(|p| p.lab).collect();
    let n_locked = fixed.len();
    let n_free = k - n_locked;

    let mut centroids = init_centroids(&samples, n_free, &fixed);
    while centroids.len() < k {
        centroids.push(samples[0].lab);
    }
    centroids.truncate(k);

    if n_free > 0 {
        lloyd(&samples, &mut centroids, n_locked);
    }

    let mut out = Vec::with_capacity(k);
    for (i, c) in centroids.iter().enumerate() {
        if i < n_locked {
            out.push(locked[i].clone());
        } else {
            out.push(PaletteEntry {
                rgb: lab_to_rgb(*c),
                lab: *c,
                locked: false,
                name: None,
                kind: ColorKind::Solid,
            });
        }
    }
    Ok(out)
}

/// Mean silhouette over the down-sampled set. Cheaper than the textbook
/// O(n²) variant because we measure each sample only against centroids.
fn silhouette_centroidal(samples: &[WeightedSample], centroids: &[[f32; 3]]) -> f32 {
    let (sum, w_sum) = samples
        .par_iter()
        .map(|s| {
            let mut a = f32::INFINITY;
            let mut a_idx = 0usize;
            for (i, c) in centroids.iter().enumerate() {
                let d = dist_sq(s.lab, *c).sqrt();
                if d < a {
                    a = d;
                    a_idx = i;
                }
            }
            let mut b = f32::INFINITY;
            for (i, c) in centroids.iter().enumerate() {
                if i == a_idx {
                    continue;
                }
                let d = dist_sq(s.lab, *c).sqrt();
                if d < b {
                    b = d;
                }
            }
            if a.is_finite() && b.is_finite() {
                let m = a.max(b);
                if m > 0.0 {
                    ((b - a) / m * s.weight, s.weight)
                } else {
                    (0.0, s.weight)
                }
            } else {
                (0.0, 0.0)
            }
        })
        .reduce(|| (0.0, 0.0), |a, b| (a.0 + b.0, a.1 + b.1));

    if w_sum > 0.0 {
        sum / w_sum
    } else {
        0.0
    }
}

/// Conta "modos de cor" perceptuais — agrupa pixels em buckets Lab,
/// soma a massa dos buckets vizinhos (within MERGE_RADIUS²) e devolve
/// quantos clusters distintos têm massa significativa (≥ MIN_MASS_PCT
/// do total). É a heurística certa pra imagens vetoriais/icones onde
/// 95% é fundo, 4% é shape e 1% é detalhe — a silhueta sozinha falha
/// porque o desequilíbrio de massa empurra k pra 2. Centróide retornado
/// = média ponderada dos buckets do cluster.
fn detect_color_modes(img: &image::RgbaImage) -> Vec<(f32, [f32; 3])> {
    // Massa por bucket, em pixels (peso = contagem bruta — não passa
    // pelo expoente de sensibilidade aqui, queremos a distribuição real).
    let pixels: &[u8] = img.as_raw();
    let n = pixels.len() / 4;
    let mut buckets = vec![(0u32, 0f32, 0f32, 0f32); N_BUCKETS];
    let mut total = 0u32;
    for i in 0..n {
        let p = i * 4;
        if pixels[p + 3] < 16 {
            continue;
        }
        let lab = rgb_to_lab(pixels[p], pixels[p + 1], pixels[p + 2]);
        let idx = bucket_index(lab);
        let e = &mut buckets[idx];
        e.0 += 1;
        e.1 += lab[0];
        e.2 += lab[1];
        e.3 += lab[2];
        total += 1;
    }
    if total == 0 {
        return Vec::new();
    }

    // Limiar de massa: 0.1% do total. Qualquer cluster com menos é
    // considerado ruído (compressão JPG, AA das bordas).
    const MIN_MASS_PCT: f32 = 0.001;
    let min_mass = (total as f32 * MIN_MASS_PCT).max(8.0);

    // Lista de buckets não-vazios ordenada por massa decrescente —
    // assim o cluster dominante "puxa" primeiro e os vizinhos
    // ficam-se a ele.
    let mut entries: Vec<(u32, [f32; 3])> = buckets
        .iter()
        .filter(|b| (b.0 as f32) >= min_mass)
        .map(|(c, sl, sa, sb)| {
            let cf = *c as f32;
            (*c, [sl / cf, sa / cf, sb / cf])
        })
        .collect();
    entries.sort_by(|a, b| b.0.cmp(&a.0));

    // Aglomeração simples por raio perceptual em Lab — 12 unidades é
    // a fronteira clássica entre "mesma cor" e "cor diferente" no
    // espaço CIE-Lab (ΔE ≈ 12 ≈ visível ao olho mas ainda contestável).
    const MERGE_R_SQ: f32 = 12.0 * 12.0;
    let mut clusters: Vec<(f32, [f32; 3])> = Vec::new();
    for (count, lab) in entries {
        let mut placed = false;
        for c in clusters.iter_mut() {
            if dist_sq(c.1, lab) < MERGE_R_SQ {
                let w_old = c.0;
                let w_new = count as f32;
                let total_w = w_old + w_new;
                c.1 = [
                    (c.1[0] * w_old + lab[0] * w_new) / total_w,
                    (c.1[1] * w_old + lab[1] * w_new) / total_w,
                    (c.1[2] * w_old + lab[2] * w_new) / total_w,
                ];
                c.0 = total_w;
                placed = true;
                break;
            }
        }
        if !placed {
            clusters.push((count as f32, lab));
        }
    }
    clusters.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    clusters
}

pub fn auto_detect_k(image_bytes: &[u8]) -> AppResult<usize> {
    let img = decode_rgba(image_bytes)?;

    // 1) Tenta primeiro detectar modos de cor distintos. Pra imagens
    //    "vetor-like" (ícones, logos, ChatGPT-style) isso casa quase
    //    perfeitamente com o k que o usuário esperaria.
    let modes = detect_color_modes(&img);
    if !modes.is_empty() && modes.len() <= 16 {
        // Se há ≤ 16 modos distintos com massa significativa, esse já
        // é o k ideal — sem necessidade de silhueta. Mínimo 2 (mesmo
        // se a imagem for monocromática, k=1 dá pra ninguém).
        return Ok(modes.len().max(2));
    }

    // 2) Fallback: imagens fotográficas / com gradientes contínuos
    //    têm centenas de modos por causa da granularidade do bucket.
    //    Cai pra silhueta como antes.
    let samples = build_samples(&img, Sensitivity::Medium);
    if samples.is_empty() {
        return Err(AppError::InvalidInput("image has no opaque pixels".into()));
    }

    let mut best_k = 2usize;
    let mut best_score = f32::NEG_INFINITY;
    for k in 2..=16usize {
        if samples.len() < k {
            break;
        }
        let mut centroids = init_centroids(&samples, k, &[]);
        centroids.truncate(k);
        lloyd(&samples, &mut centroids, 0);
        let s = silhouette_centroidal(&samples, &centroids);
        if s > best_score {
            best_score = s;
            best_k = k;
        }
    }
    Ok(best_k)
}
