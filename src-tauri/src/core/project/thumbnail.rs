//! Cross-format thumbnail generator. Picks the right strategy based on
//! file extension:
//!   - `.vmproj`  → read embedded `thumbnail.png` from the zip
//!   - everything else → decode as image and resize to 256² Lanczos3

use crate::core::project::load;
use crate::error::AppResult;
use image::ImageFormat;
use std::io::Cursor;
use std::path::Path;

const SIZE: u32 = 256;

pub fn for_path(path: &Path) -> AppResult<Vec<u8>> {
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if ext == "vmproj" {
        return load::read_thumbnail(path);
    }
    let bytes = std::fs::read(path)?;
    let decoded = image::load_from_memory(&bytes)?;
    let small = decoded.resize(SIZE, SIZE, image::imageops::FilterType::Lanczos3);
    let mut out = Vec::new();
    small.write_to(&mut Cursor::new(&mut out), ImageFormat::Png)?;
    Ok(out)
}
