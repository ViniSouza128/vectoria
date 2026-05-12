use crate::error::{AppError, AppResult};
use std::path::Path;

pub struct ImageInfo {
    pub width: u32,
    pub height: u32,
    pub color: &'static str,
    pub bytes: u64,
}

pub fn probe(path: &Path) -> AppResult<ImageInfo> {
    if !path.exists() {
        return Err(AppError::InvalidInput(format!("file not found: {}", path.display())));
    }
    let bytes = std::fs::metadata(path)?.len();

    let reader = image::ImageReader::open(path)?
        .with_guessed_format()?;
    let (width, height) = reader.into_dimensions()?;

    // Re-open just to read color type without decoding pixels.
    let reader2 = image::ImageReader::open(path)?.with_guessed_format()?;
    let format = reader2.format();
    let color = match format {
        Some(image::ImageFormat::Png) => "rgba",
        Some(image::ImageFormat::Jpeg) => "rgb",
        Some(image::ImageFormat::Bmp) => "rgb",
        Some(image::ImageFormat::Gif) => "rgba",
        Some(image::ImageFormat::Tiff) => "rgb",
        Some(image::ImageFormat::WebP) => "rgba",
        _ => "unknown",
    };

    Ok(ImageInfo { width, height, color, bytes })
}
