use crate::core::palette::PaletteEntry;
use crate::core::segmentation::{aa_rejection, confidence, region_growing, rle, AaMode};
use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::path::PathBuf;

#[derive(Serialize)]
pub struct SegmentationResult {
    pub width: u32,
    pub height: u32,
    /// Connected-component count after AA rejection (informational only —
    /// the RLE encodes palette indices, not CCL ids).
    pub region_count: u32,
    pub rle_bytes: Vec<u8>,
    /// PNG-encoded grayscale confidence map. 0 = ambiguous (boundary),
    /// 255 = confident.
    pub heatmap_png: Vec<u8>,
    pub elapsed_ms: u64,
    /// Per-stage timing in ms. Useful for perf-budget verification (E02
    /// target: 2048² < 1500 ms).
    pub stage_ms: StageTimings,
}

#[derive(Serialize)]
pub struct StageTimings {
    pub decode_ms: u64,
    pub assign_ms: u64,
    pub cc1_ms: u64,
    pub aa_ms: u64,
    pub cc2_ms: u64,
    pub rle_ms: u64,
    pub heatmap_ms: u64,
}

#[tauri::command]
pub fn run_segmentation(
    path: PathBuf,
    palette: Vec<PaletteEntry>,
    min_pixels: u32,
    aa_rejection: String,
) -> AppResult<SegmentationResult> {
    if palette.is_empty() {
        return Err(AppError::InvalidInput("palette is empty".into()));
    }
    if palette.len() > 32 {
        return Err(AppError::InvalidInput(format!(
            "palette > 32 colours ({})",
            palette.len()
        )));
    }

    let mode = AaMode::parse(&aa_rejection);
    let t_total = std::time::Instant::now();

    let t0 = std::time::Instant::now();
    let bytes = std::fs::read(&path)?;
    let img = image::load_from_memory(&bytes)?.to_rgba8();
    let (w, h) = img.dimensions();
    let rgba = img.as_raw();
    let decode_ms = t0.elapsed().as_millis() as u64;

    let t0 = std::time::Instant::now();
    let (mut labels, gaps) = region_growing::assign_palette(rgba, &palette);
    let assign_ms = t0.elapsed().as_millis() as u64;

    let t0 = std::time::Instant::now();
    let (cc, cc_count) = region_growing::cc_4conn(&labels, w, h);
    let cc1_ms = t0.elapsed().as_millis() as u64;

    let t0 = std::time::Instant::now();
    aa_rejection::apply(&mut labels, &cc, cc_count, w, h, mode, min_pixels);
    let aa_ms = t0.elapsed().as_millis() as u64;

    let t0 = std::time::Instant::now();
    let (_, final_cc) = region_growing::cc_4conn(&labels, w, h);
    let cc2_ms = t0.elapsed().as_millis() as u64;

    let t0 = std::time::Instant::now();
    let rle_bytes = rle::encode(&labels);
    let rle_ms = t0.elapsed().as_millis() as u64;

    let t0 = std::time::Instant::now();
    let heatmap_png = confidence::to_grayscale_png(&gaps, w, h)?;
    let heatmap_ms = t0.elapsed().as_millis() as u64;

    let elapsed_ms = t_total.elapsed().as_millis() as u64;
    log::info!(
        "segmentation {}×{}: {} ms total (decode {}, assign {}, cc1 {}, aa {}, cc2 {}, rle {}, heatmap {}) → {} regions",
        w, h, elapsed_ms, decode_ms, assign_ms, cc1_ms, aa_ms, cc2_ms, rle_ms, heatmap_ms, final_cc
    );

    Ok(SegmentationResult {
        width: w,
        height: h,
        region_count: final_cc,
        rle_bytes,
        heatmap_png,
        elapsed_ms,
        stage_ms: StageTimings {
            decode_ms,
            assign_ms,
            cc1_ms,
            aa_ms,
            cc2_ms,
            rle_ms,
            heatmap_ms,
        },
    })
}
