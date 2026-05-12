use crate::core::project::manifest::{ProjectStateDto, SegmentationDto, SCHEMA_VERSION};
use crate::error::{AppError, AppResult};
use image::ImageFormat;
use std::io::{Cursor, Write};
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::CompressionMethod;
use zip::ZipWriter;

/// Magic header on `segmentation.bin`: "VMSG" little-endian.
const SEG_MAGIC: u32 = 0x4756_4D53;
const THUMBNAIL_MAX: u32 = 256;

pub fn save(target: &Path, dto: &ProjectStateDto) -> AppResult<()> {
    if dto.manifest.schema != SCHEMA_VERSION {
        return Err(AppError::Unsupported(format!(
            "writing schema {} not supported (writer is {})",
            dto.manifest.schema, SCHEMA_VERSION
        )));
    }

    let source_bytes = std::fs::read(&dto.source_path)?;
    let decoded = image::load_from_memory(&source_bytes)?;
    let source_png = encode_png(&decoded)?;
    let thumbnail_png = make_thumbnail(&decoded)?;

    let file = std::fs::File::create(target)?;
    let mut zip = ZipWriter::new(file);
    let deflate = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    let store = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);

    let manifest_json = serde_json::to_vec_pretty(&dto.manifest)
        .map_err(|e| AppError::Internal(format!("manifest serialize: {e}")))?;
    write_entry(&mut zip, "manifest.json", &manifest_json, deflate)?;

    // source.png stays uncompressed — PNG is already deflated internally,
    // re-deflating with Stored skips a slow pass on save and the largest
    // single entry in the archive.
    write_entry(&mut zip, "source.png", &source_png, store)?;
    write_entry(&mut zip, "thumbnail.png", &thumbnail_png, store)?;

    if !dto.palette.is_empty() {
        let palette_json = serde_json::to_vec_pretty(&dto.palette)
            .map_err(|e| AppError::Internal(format!("palette serialize: {e}")))?;
        write_entry(&mut zip, "palette.json", &palette_json, deflate)?;
    }

    if let Some(seg) = &dto.segmentation {
        let buf = encode_segmentation(seg);
        write_entry(&mut zip, "segmentation.bin", &buf, deflate)?;
    }

    if let Some(svg) = &dto.svg {
        write_entry(&mut zip, "vector.svg", svg.as_bytes(), deflate)?;
    }

    let layers_json = serde_json::to_vec_pretty(&dto.layers)
        .map_err(|e| AppError::Internal(format!("layers serialize: {e}")))?;
    write_entry(&mut zip, "layers.json", &layers_json, deflate)?;

    let settings = serde_json::json!({
        "paletteUi": dto.palette_ui,
        "segmentationUi": dto.segmentation_ui,
        "smoothingUi": dto.smoothing_ui,
    });
    let settings_json = serde_json::to_vec_pretty(&settings)
        .map_err(|e| AppError::Internal(format!("settings serialize: {e}")))?;
    write_entry(&mut zip, "settings.json", &settings_json, deflate)?;

    zip.finish()
        .map_err(|e| AppError::Internal(format!("zip finish: {e}")))?;
    log::info!("saved project to {}", target.display());
    Ok(())
}

fn write_entry<W: std::io::Write + std::io::Seek>(
    zip: &mut ZipWriter<W>,
    name: &str,
    data: &[u8],
    opts: SimpleFileOptions,
) -> AppResult<()> {
    zip.start_file(name, opts)
        .map_err(|e| AppError::Internal(format!("zip start_file {name}: {e}")))?;
    zip.write_all(data)?;
    Ok(())
}

fn encode_png(img: &image::DynamicImage) -> AppResult<Vec<u8>> {
    let mut buf = Vec::new();
    img.write_to(&mut Cursor::new(&mut buf), ImageFormat::Png)?;
    Ok(buf)
}

fn make_thumbnail(img: &image::DynamicImage) -> AppResult<Vec<u8>> {
    let small = img.resize(THUMBNAIL_MAX, THUMBNAIL_MAX, image::imageops::FilterType::Lanczos3);
    encode_png(&small)
}

fn encode_segmentation(seg: &SegmentationDto) -> Vec<u8> {
    let mut buf = Vec::with_capacity(seg.rle_bytes.len() + 20);
    buf.extend_from_slice(&SEG_MAGIC.to_le_bytes());
    buf.extend_from_slice(&SCHEMA_VERSION.to_le_bytes());
    buf.extend_from_slice(&seg.width.to_le_bytes());
    buf.extend_from_slice(&seg.height.to_le_bytes());
    buf.extend_from_slice(&seg.region_count.to_le_bytes());
    buf.extend_from_slice(&seg.rle_bytes);
    buf
}
