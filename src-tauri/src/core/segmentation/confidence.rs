//! Confidence map. See `region_growing::assign_palette` for how the
//! per-pixel gap is computed. This module is just the PNG-encoding
//! wrapper so the command layer doesn't grow image-crate noise.

use crate::error::{AppError, AppResult};
use image::codecs::png::PngEncoder;
use image::{ExtendedColorType, ImageEncoder};

pub fn to_grayscale_png(data: &[u8], w: u32, h: u32) -> AppResult<Vec<u8>> {
    if (data.len() as u32) != w * h {
        return Err(AppError::Internal(format!(
            "confidence buffer wrong size: {} vs {}×{}",
            data.len(),
            w,
            h
        )));
    }
    let mut buf = Vec::with_capacity((w * h) as usize / 4);
    PngEncoder::new(&mut buf)
        .write_image(data, w, h, ExtendedColorType::L8)
        .map_err(image::ImageError::from)?;
    Ok(buf)
}
