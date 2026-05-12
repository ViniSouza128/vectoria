use crate::core::palette;
use crate::core::palette::{PaletteEntry, Sensitivity};
use crate::error::AppResult;
use std::path::PathBuf;

#[tauri::command]
pub fn quantize_palette(
    path: PathBuf,
    k: usize,
    locked: Vec<PaletteEntry>,
    sensitivity: String,
) -> AppResult<Vec<PaletteEntry>> {
    let bytes = std::fs::read(&path)?;
    let sens = Sensitivity::parse(&sensitivity);
    let t = std::time::Instant::now();
    let result = palette::quantize(&bytes, k, &locked, sens)?;
    log::info!(
        "quantize_palette: {} ms (k={k}, locked={}, sensitivity={sensitivity:?}) → {} colours",
        t.elapsed().as_millis(),
        locked.len(),
        result.len()
    );
    Ok(result)
}

#[tauri::command]
pub fn auto_detect_k(path: PathBuf) -> AppResult<usize> {
    let bytes = std::fs::read(&path)?;
    let t = std::time::Instant::now();
    let k = palette::auto_detect_k(&bytes)?;
    log::info!("auto_detect_k: {} ms → k={k}", t.elapsed().as_millis());
    Ok(k)
}
