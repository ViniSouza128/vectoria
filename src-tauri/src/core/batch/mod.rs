//! Batch pipeline: takes a list of files + shared settings, runs the
//! full quantize → segment → vectorize → write pipeline on each, in
//! parallel up to the configured worker count. Cancellation + per-file
//! progress flow back through a callback channel the command layer
//! wires to Tauri events.
//!
//! Why rolled by hand vs reusing `commands::vector::vectorize`? The
//! single-file IPC carries event emission + `AppHandle` coupling we
//! don't want on the hot batch path. The batch runner takes plain
//! callbacks so unit tests can drive it without a Tauri shell. See
//! DECISIONS 074.

use crate::core::export::{ai, dxf as dxf_writer, emf, eps, pdf, raster, svg as svg_writer, svgdoc};
use crate::core::palette::{quantize, Sensitivity};
use crate::core::segmentation::{aa_rejection, region_growing, AaMode};
use crate::core::tracing::{vectorize, SmoothingConfig};
use crate::error::{AppError, AppResult};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum BatchFormat {
    Svg,
    Eps,
    Pdf,
    Ai,
    Emf,
    Dxf,
    Png,
    Jpg,
    Tiff,
    Webp,
}

// `encode()` returns the extension along with the bytes so callers
// never need a separate `format.ext()` lookup. The variant ordering
// is fixed by the JSON shape sent from the frontend.

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchSettings {
    pub palette_k: usize,
    /// "low" | "medium" | "high". Parsed via `Sensitivity::parse`
    /// inside the runner so the upstream enum doesn't need
    /// `Deserialize`.
    pub palette_sensitivity: String,
    pub min_pixels: u32,
    pub aa_rejection: String,
    pub smoothing: SmoothingConfig,
    pub format: BatchFormat,
    pub raster_width: Option<u32>,
    pub raster_height: Option<u32>,
    pub jpg_quality: Option<u8>,
    /// Concurrent files in flight. 0 = use all logical CPUs.
    pub threads: usize,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchOutput {
    pub folder: PathBuf,
    /// Same placeholders as the export-preset template: `{name_no_ext}`,
    /// `{name}`, `{date}`, `{w}x{h}`, `{format}`, `{preset}`. Sanitised
    /// for Windows-reserved chars before writing.
    pub filename_template: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileResult {
    pub source: PathBuf,
    pub output: Option<PathBuf>,
    pub bytes_written: u64,
    pub error: Option<String>,
    pub elapsed_ms: u64,
}

/// One progress event. The runner emits these between stages so the
/// frontend can update a per-file progress bar without polling.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileProgress {
    pub source: PathBuf,
    pub percent: u32,
    pub stage: &'static str,
}

pub type ProgressCallback = dyn Fn(FileProgress) + Send + Sync;

#[derive(Default)]
pub struct BatchReport {
    pub results: Vec<FileResult>,
    pub cancelled: bool,
}

/// Drive a batch run synchronously (the caller is expected to call
/// from a blocking task; the rayon thread pool eats the CPU work).
///
/// The `cancel` flag, when flipped, makes new files short-circuit
/// before processing — in-flight files still complete their current
/// pipeline stage but no further work starts.
pub fn run(
    files: Vec<PathBuf>,
    settings: BatchSettings,
    output: BatchOutput,
    cancel: Arc<AtomicBool>,
    progress: Arc<ProgressCallback>,
) -> BatchReport {
    std::fs::create_dir_all(&output.folder).ok();

    let threads = if settings.threads == 0 {
        num_cpus()
    } else {
        settings.threads
    };
    // Scope a fresh pool so the global rayon pool's settings (used by
    // the single-file IPC path) stay untouched.
    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(threads.max(1))
        .build()
        .ok();

    let process = |path: &PathBuf| -> FileResult {
        let started = std::time::Instant::now();
        if cancel.load(Ordering::Relaxed) {
            return FileResult {
                source: path.clone(),
                output: None,
                bytes_written: 0,
                error: Some("cancelled".into()),
                elapsed_ms: 0,
            };
        }
        match run_one(path, &settings, &output, &cancel, progress.clone()) {
            Ok((written, bytes)) => FileResult {
                source: path.clone(),
                output: Some(written),
                bytes_written: bytes,
                error: None,
                elapsed_ms: started.elapsed().as_millis() as u64,
            },
            Err(e) => FileResult {
                source: path.clone(),
                output: None,
                bytes_written: 0,
                error: Some(e.to_string()),
                elapsed_ms: started.elapsed().as_millis() as u64,
            },
        }
    };

    let results: Vec<FileResult> = if let Some(pool) = pool {
        pool.install(|| files.par_iter().map(process).collect())
    } else {
        files.iter().map(process).collect()
    };

    BatchReport {
        cancelled: cancel.load(Ordering::Relaxed),
        results,
    }
}

fn run_one(
    path: &Path,
    settings: &BatchSettings,
    output: &BatchOutput,
    cancel: &Arc<AtomicBool>,
    progress: Arc<ProgressCallback>,
) -> AppResult<(PathBuf, u64)> {
    let emit = |percent: u32, stage: &'static str| {
        progress(FileProgress {
            source: path.to_path_buf(),
            percent,
            stage,
        });
    };
    emit(0, "Reading");
    let bytes = std::fs::read(path)?;
    if cancel.load(Ordering::Relaxed) {
        return Err(AppError::Internal("cancelled".into()));
    }

    emit(10, "Quantising");
    let sens = Sensitivity::parse(&settings.palette_sensitivity);
    let palette = quantize(&bytes, settings.palette_k, &[], sens)?;
    if cancel.load(Ordering::Relaxed) {
        return Err(AppError::Internal("cancelled".into()));
    }

    emit(35, "Segmenting");
    let img = image::load_from_memory(&bytes)?.to_rgba8();
    let (w, h) = img.dimensions();
    let rgba = img.as_raw();
    let (mut labels, _gaps) = region_growing::assign_palette(rgba, &palette);
    let (cc, cc_count) = region_growing::cc_4conn(&labels, w, h);
    let mode = AaMode::parse(&settings.aa_rejection);
    aa_rejection::apply(&mut labels, &cc, cc_count, w, h, mode, settings.min_pixels);
    if cancel.load(Ordering::Relaxed) {
        return Err(AppError::Internal("cancelled".into()));
    }

    emit(60, "Vectorising");
    let trace = vectorize(&labels, w, h, &palette, settings.smoothing, |_, _| {})?;
    if cancel.load(Ordering::Relaxed) {
        return Err(AppError::Internal("cancelled".into()));
    }

    emit(85, "Encoding");
    let (bytes_out, ext) = encode(&trace.svg, settings, w, h)?;
    let filename = render_filename(
        &output.filename_template,
        path,
        ext,
        settings.raster_width.unwrap_or(w),
        settings.raster_height.unwrap_or(h),
    );
    let target = output.folder.join(filename);
    std::fs::write(&target, &bytes_out)?;
    let written = bytes_out.len() as u64;
    emit(100, "Done");
    Ok((target, written))
}

fn encode(
    svg: &str,
    settings: &BatchSettings,
    w: u32,
    h: u32,
) -> AppResult<(Vec<u8>, &'static str)> {
    let rw = settings.raster_width.unwrap_or(w);
    let rh = settings.raster_height.unwrap_or(h);
    match settings.format {
        BatchFormat::Svg => Ok((svg_writer::pretty(svg).into_bytes(), "svg")),
        BatchFormat::Eps => {
            let doc = svgdoc::parse(svg);
            Ok((eps::write(&doc).into_bytes(), "eps"))
        }
        BatchFormat::Ai => {
            let doc = svgdoc::parse(svg);
            Ok((ai::write(&doc).into_bytes(), "ai"))
        }
        BatchFormat::Pdf => {
            let doc = svgdoc::parse(svg);
            let bytes = pdf::write(&doc).map_err(AppError::Internal)?;
            Ok((bytes, "pdf"))
        }
        BatchFormat::Emf => {
            let doc = svgdoc::parse(svg);
            Ok((emf::write(&doc), "emf"))
        }
        BatchFormat::Dxf => {
            let doc = svgdoc::parse(svg);
            let bytes = dxf_writer::write(&doc).map_err(AppError::Internal)?;
            Ok((bytes, "dxf"))
        }
        BatchFormat::Png => {
            let pixmap = raster::rasterise(svg, raster::RasterOpts { width: rw, height: rh })
                .map_err(AppError::Internal)?;
            let bytes = pixmap
                .encode_png()
                .map_err(|e| AppError::Internal(format!("png encode: {e}")))?;
            Ok((bytes, "png"))
        }
        BatchFormat::Jpg => {
            let bytes = raster::write_jpg(
                svg,
                raster::JpgOpts {
                    width: rw,
                    height: rh,
                    quality: settings.jpg_quality.unwrap_or(85),
                },
            )
            .map_err(AppError::Internal)?;
            Ok((bytes, "jpg"))
        }
        BatchFormat::Tiff => {
            let bytes = raster::write_tiff(
                svg,
                raster::TiffOpts {
                    width: rw,
                    height: rh,
                    alpha: true,
                },
            )
            .map_err(AppError::Internal)?;
            Ok((bytes, "tiff"))
        }
        BatchFormat::Webp => {
            let bytes = raster::write_webp(
                svg,
                raster::WebpOpts {
                    width: rw,
                    height: rh,
                    quality: 85,
                    lossless: true,
                },
            )
            .map_err(AppError::Internal)?;
            Ok((bytes, "webp"))
        }
    }
}

fn render_filename(template: &str, source: &Path, format_ext: &str, w: u32, h: u32) -> String {
    let stem = source
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("untitled");
    let name = source
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("untitled");
    let date = chrono::Local::now().format("%Y-%m-%d").to_string();
    let rendered = template
        .replace("{name_no_ext}", stem)
        .replace("{name}", name)
        .replace("{date}", &date)
        .replace("{w}x{h}", &format!("{}x{}", w, h))
        .replace("{w}", &w.to_string())
        .replace("{h}", &h.to_string())
        .replace("{format}", format_ext)
        .replace("{preset}", "batch");
    let cleaned: String = rendered
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let cleaned = cleaned.trim().to_string();
    let lower = cleaned.to_lowercase();
    let dot_suffix = format!(".{}", format_ext.to_lowercase());
    if lower.ends_with(&dot_suffix) {
        cleaned
    } else {
        format!("{}.{}", cleaned, format_ext)
    }
}

fn num_cpus() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn template_renders_with_placeholders() {
        let p = PathBuf::from("/tmp/logo.png");
        let name = render_filename("{name_no_ext}-{w}x{h}.{format}", &p, "svg", 128, 64);
        assert_eq!(name, "logo-128x64.svg");
    }

    #[test]
    fn template_strips_windows_reserved() {
        let p = PathBuf::from("/tmp/odd:name?.png");
        // Template references {name} so the unsafe characters reach
        // the sanitiser.
        let name = render_filename("{name}", &p, "svg", 0, 0);
        // Source basename is "odd:name?.png" → sanitised → "odd_name_.png" → suffix appended.
        assert!(!name.contains(':'));
        assert!(!name.contains('?'));
        assert!(name.ends_with(".svg"));
    }

    #[test]
    fn template_appends_extension_once() {
        let p = PathBuf::from("/tmp/logo.png");
        let with = render_filename("{name_no_ext}.{format}", &p, "svg", 0, 0);
        let without = render_filename("{name_no_ext}", &p, "svg", 0, 0);
        assert_eq!(with, "logo.svg");
        assert_eq!(without, "logo.svg");
    }
}
