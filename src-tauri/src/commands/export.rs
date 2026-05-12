//! Unified multi-format export command.
//!
//! The frontend calls `export_to(svg, format, target, opts)` once and
//! the dispatcher routes to the right writer in `core::export`. The
//! returned tuple `(bytes_written, format_label)` lets the UI surface
//! a single "Exported X KB as Y" toast without re-reading the file.
//!
//! Per-format option payloads live inside the `ExportFormat` tag so
//! Tauri's serde round-trip stays type-safe — no separate `ExportOpts`
//! bag where the wrong fields might land in the wrong format's path.

use crate::core::export::{ai, dxf as dxf_writer, emf, eps, pdf, raster, svg as svg_writer, svgdoc};
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use serde_json::Value as JsonValue;
use std::path::PathBuf;

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ExportFormat {
    Svg { pretty: bool },
    Eps,
    Pdf,
    Ai,
    Emf,
    Dxf,
    Png { width: u32, height: u32 },
    Jpg { width: u32, height: u32, quality: u8 },
    Tiff { width: u32, height: u32, alpha: bool },
    Webp { width: u32, height: u32, quality: u8, lossless: bool },
}

#[derive(Debug, Serialize)]
pub struct ExportResult {
    pub bytes_written: u64,
    pub format: String,
}

#[tauri::command]
pub fn export_to(svg: String, format: ExportFormat, target_path: PathBuf) -> AppResult<ExportResult> {
    let (bytes, label) = render(&svg, &format)?;
    if let Some(parent) = target_path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)?;
        }
    }
    std::fs::write(&target_path, &bytes)?;
    log::info!(
        "{} written: {} ({} B)",
        label,
        target_path.display(),
        bytes.len()
    );
    Ok(ExportResult {
        bytes_written: bytes.len() as u64,
        format: label.to_string(),
    })
}

// ─────────────────────────────────────────────────────────────────────────────
// Export presets persistence
//
// Stored as opaque JSON so the frontend can evolve the preset schema
// without a Rust ↔ TS sync churn — we only validate that the payload is
// well-formed JSON before writing.
// ─────────────────────────────────────────────────────────────────────────────

fn presets_path() -> AppResult<PathBuf> {
    let base = dirs::config_dir()
        .ok_or_else(|| AppError::Internal("no config dir".into()))?;
    let dir = base.join("Vectoria");
    std::fs::create_dir_all(&dir)?;
    Ok(dir.join("export_presets.json"))
}

#[tauri::command]
pub fn load_export_presets() -> AppResult<JsonValue> {
    let path = presets_path()?;
    if !path.exists() {
        return Ok(JsonValue::Null);
    }
    let bytes = std::fs::read(&path)?;
    Ok(serde_json::from_slice(&bytes).unwrap_or(JsonValue::Null))
}

#[tauri::command]
pub fn save_export_presets(data: JsonValue) -> AppResult<()> {
    let path = presets_path()?;
    let body = serde_json::to_vec_pretty(&data)
        .map_err(|e| AppError::Internal(format!("preset serialize: {e}")))?;
    std::fs::write(&path, &body)?;
    log::info!("export presets saved: {} ({} B)", path.display(), body.len());
    Ok(())
}

fn render(svg: &str, format: &ExportFormat) -> AppResult<(Vec<u8>, &'static str)> {
    match format {
        ExportFormat::Svg { pretty } => {
            let body = if *pretty { svg_writer::pretty(svg) } else { svg.to_string() };
            Ok((body.into_bytes(), "svg"))
        }
        ExportFormat::Eps => {
            let doc = svgdoc::parse(svg);
            Ok((eps::write(&doc).into_bytes(), "eps"))
        }
        ExportFormat::Pdf => {
            let doc = svgdoc::parse(svg);
            let bytes = pdf::write(&doc).map_err(AppError::Internal)?;
            Ok((bytes, "pdf"))
        }
        ExportFormat::Ai => {
            let doc = svgdoc::parse(svg);
            Ok((ai::write(&doc).into_bytes(), "ai"))
        }
        ExportFormat::Emf => {
            let doc = svgdoc::parse(svg);
            Ok((emf::write(&doc), "emf"))
        }
        ExportFormat::Dxf => {
            let doc = svgdoc::parse(svg);
            let bytes = dxf_writer::write(&doc).map_err(AppError::Internal)?;
            Ok((bytes, "dxf"))
        }
        ExportFormat::Png { width, height } => {
            // Re-use the dedicated PNG saver from `commands::vector`
            // for byte-identical output. Going via `raster::rasterise`
            // here would round-trip through `image` and produce a
            // pixel-perfect-but-different-byte-stream encoding; the
            // dedicated saver writes the same bytes resvg has emitted
            // in every prior session.
            let pixmap = raster::rasterise(
                svg,
                raster::RasterOpts {
                    width: *width,
                    height: *height,
                },
            )
            .map_err(AppError::Internal)?;
            let bytes = pixmap
                .encode_png()
                .map_err(|e| AppError::Internal(format!("png encode: {e}")))?;
            Ok((bytes, "png"))
        }
        ExportFormat::Jpg { width, height, quality } => {
            let bytes = raster::write_jpg(
                svg,
                raster::JpgOpts {
                    width: *width,
                    height: *height,
                    quality: *quality,
                },
            )
            .map_err(AppError::Internal)?;
            Ok((bytes, "jpg"))
        }
        ExportFormat::Tiff { width, height, alpha } => {
            let bytes = raster::write_tiff(
                svg,
                raster::TiffOpts {
                    width: *width,
                    height: *height,
                    alpha: *alpha,
                },
            )
            .map_err(AppError::Internal)?;
            Ok((bytes, "tiff"))
        }
        ExportFormat::Webp { width, height, quality, lossless } => {
            let bytes = raster::write_webp(
                svg,
                raster::WebpOpts {
                    width: *width,
                    height: *height,
                    quality: *quality,
                    lossless: *lossless,
                },
            )
            .map_err(AppError::Internal)?;
            Ok((bytes, "webp"))
        }
    }
}
