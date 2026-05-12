use crate::core::palette::PaletteEntry;
use crate::core::project::manifest::{Manifest, ProjectStateDto, SegmentationDto, SCHEMA_VERSION};
use crate::core::project::migrate;
use crate::error::{AppError, AppResult};
use std::io::Read;
use std::path::{Path, PathBuf};

const SEG_MAGIC: u32 = 0x4756_4D53;

pub fn load(source: &Path) -> AppResult<ProjectStateDto> {
    let file = std::fs::File::open(source)?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| AppError::Internal(format!("zip open: {e}")))?;

    let manifest = read_manifest(&mut archive)?;
    migrate::run(&manifest)?;

    let working = working_dir(&manifest.id)?;
    std::fs::create_dir_all(&working)?;
    let source_path = working.join("source.png");
    extract_to_path(&mut archive, "source.png", &source_path)?;

    let palette: Vec<PaletteEntry> = read_optional_json(&mut archive, "palette.json")?
        .unwrap_or_default();
    let segmentation = read_segmentation(&mut archive)?;
    let svg = read_optional_string(&mut archive, "vector.svg")?;
    let layers: crate::core::layers::LayerStack =
        read_optional_json(&mut archive, "layers.json")?.unwrap_or_default();
    let (palette_ui, segmentation_ui, smoothing_ui) = read_settings(&mut archive)?;

    log::info!("loaded project {} ({})", manifest.name, source.display());

    Ok(ProjectStateDto {
        manifest,
        source_path: source_path.to_string_lossy().to_string(),
        palette,
        segmentation,
        svg,
        layers,
        palette_ui,
        segmentation_ui,
        smoothing_ui,
    })
}

pub fn read_thumbnail(source: &Path) -> AppResult<Vec<u8>> {
    let file = std::fs::File::open(source)?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|e| AppError::Internal(format!("zip open: {e}")))?;
    let mut entry = archive
        .by_name("thumbnail.png")
        .map_err(|e| AppError::Internal(format!("no thumbnail.png: {e}")))?;
    let mut buf = Vec::with_capacity(entry.size() as usize);
    entry.read_to_end(&mut buf)?;
    Ok(buf)
}

fn read_manifest<R: std::io::Read + std::io::Seek>(
    archive: &mut zip::ZipArchive<R>,
) -> AppResult<Manifest> {
    let mut entry = archive
        .by_name("manifest.json")
        .map_err(|e| AppError::Unsupported(format!("manifest.json missing: {e}")))?;
    let mut s = String::with_capacity(entry.size() as usize);
    entry.read_to_string(&mut s)?;
    let manifest: Manifest = serde_json::from_str(&s)
        .map_err(|e| AppError::Internal(format!("manifest parse: {e}")))?;
    if manifest.schema > SCHEMA_VERSION {
        return Err(AppError::Unsupported(format!(
            "schema {} > writer schema {}",
            manifest.schema, SCHEMA_VERSION
        )));
    }
    Ok(manifest)
}

fn read_segmentation<R: std::io::Read + std::io::Seek>(
    archive: &mut zip::ZipArchive<R>,
) -> AppResult<Option<SegmentationDto>> {
    let mut bytes = match archive.by_name("segmentation.bin") {
        Ok(mut e) => {
            let mut b = Vec::with_capacity(e.size() as usize);
            e.read_to_end(&mut b)?;
            b
        }
        Err(_) => return Ok(None),
    };
    if bytes.len() < 20 {
        return Err(AppError::Internal(
            "segmentation.bin truncated (header < 20 B)".into(),
        ));
    }
    let magic = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
    if magic != SEG_MAGIC {
        return Err(AppError::Unsupported(format!(
            "segmentation.bin bad magic: 0x{magic:08X}"
        )));
    }
    let width = u32::from_le_bytes([bytes[8], bytes[9], bytes[10], bytes[11]]);
    let height = u32::from_le_bytes([bytes[12], bytes[13], bytes[14], bytes[15]]);
    let region_count = u32::from_le_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
    let rle_bytes = bytes.split_off(20);
    Ok(Some(SegmentationDto {
        width,
        height,
        region_count,
        rle_bytes,
    }))
}

fn read_optional_string<R: std::io::Read + std::io::Seek>(
    archive: &mut zip::ZipArchive<R>,
    name: &str,
) -> AppResult<Option<String>> {
    match archive.by_name(name) {
        Ok(mut e) => {
            let mut s = String::with_capacity(e.size() as usize);
            e.read_to_string(&mut s)?;
            Ok(Some(s))
        }
        Err(_) => Ok(None),
    }
}

fn read_optional_json<R, T>(
    archive: &mut zip::ZipArchive<R>,
    name: &str,
) -> AppResult<Option<T>>
where
    R: std::io::Read + std::io::Seek,
    T: serde::de::DeserializeOwned,
{
    let Some(s) = read_optional_string(archive, name)? else {
        return Ok(None);
    };
    let v = serde_json::from_str(&s)
        .map_err(|e| AppError::Internal(format!("parse {name}: {e}")))?;
    Ok(Some(v))
}

fn read_settings<R: std::io::Read + std::io::Seek>(
    archive: &mut zip::ZipArchive<R>,
) -> AppResult<(serde_json::Value, serde_json::Value, serde_json::Value)> {
    let v: serde_json::Value = read_optional_json(archive, "settings.json")?
        .unwrap_or(serde_json::Value::Null);
    let get = |k: &str| v.get(k).cloned().unwrap_or(serde_json::Value::Null);
    Ok((get("paletteUi"), get("segmentationUi"), get("smoothingUi")))
}

fn extract_to_path<R: std::io::Read + std::io::Seek>(
    archive: &mut zip::ZipArchive<R>,
    name: &str,
    target: &Path,
) -> AppResult<()> {
    let mut entry = archive
        .by_name(name)
        .map_err(|e| AppError::Unsupported(format!("{name} missing: {e}")))?;
    let mut out = std::fs::File::create(target)?;
    std::io::copy(&mut entry, &mut out)?;
    Ok(())
}

fn working_dir(id: &str) -> AppResult<PathBuf> {
    let base = dirs::data_dir()
        .ok_or_else(|| AppError::Internal("no APPDATA dir".into()))?
        .join("Vectoria")
        .join("projects")
        .join(sanitize_id(id));
    Ok(base)
}

fn sanitize_id(id: &str) -> String {
    id.chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect()
}
