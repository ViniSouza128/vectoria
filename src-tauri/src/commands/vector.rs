use crate::core::export::svg as svg_writer;
use crate::core::palette::PaletteEntry;
use crate::core::segmentation::rle;
use crate::core::tracing::{
    canonical_region_id, vectorize as core_vectorize, vectorize_with_overrides as core_vectorize_overrides,
    SmoothingConfig,
};
use crate::error::{AppError, AppResult};
use resvg::{tiny_skia, usvg};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegionOverride {
    pub region_id: u32,
    pub config: SmoothingConfig,
}

#[derive(Serialize)]
pub struct VectorizeResult {
    pub svg: String,
    pub anchor_count: usize,
    pub path_count: usize,
    pub elapsed_ms: u64,
}

#[tauri::command]
pub fn vectorize(
    app: AppHandle,
    palette: Vec<PaletteEntry>,
    width: u32,
    height: u32,
    rle_bytes: Vec<u8>,
    smoothness: u32,
    num_nodes: u32,
    detect_corners: bool,
    use_aa: bool,
) -> AppResult<VectorizeResult> {
    if palette.is_empty() {
        return Err(AppError::InvalidInput("palette is empty".into()));
    }
    if width == 0 || height == 0 {
        return Err(AppError::InvalidInput("zero-sized image".into()));
    }
    let expected = (width as usize) * (height as usize);
    let labels: Vec<u8> = rle::decode(&rle_bytes)
        .into_iter()
        .map(|v| v as u8)
        .collect();
    if labels.len() != expected {
        return Err(AppError::InvalidInput(format!(
            "RLE decodes to {} px but width×height = {}",
            labels.len(),
            expected
        )));
    }

    let t0 = std::time::Instant::now();
    let cfg = SmoothingConfig {
        smoothness,
        num_nodes,
        detect_corners,
        use_aa,
    };
    let progress = |pct: u32, stage: &str| {
        let _ = app.emit(
            "task:progress",
            json!({ "taskId": "vectorize", "percent": pct, "stage": stage }),
        );
    };
    let _ = app.emit(
        "task:started",
        json!({ "taskId": "vectorize", "kind": "vectorize" }),
    );

    let output = core_vectorize(&labels, width, height, &palette, cfg, progress)?;
    let elapsed_ms = t0.elapsed().as_millis() as u64;

    log::info!(
        "vectorize {}×{}: {} ms · {} paths · {} anchors (smoothness {}, nodes {}, corners {}, aa {})",
        width,
        height,
        elapsed_ms,
        output.path_count,
        output.anchor_count,
        smoothness,
        num_nodes,
        detect_corners,
        use_aa
    );

    let _ = app.emit(
        "task:completed",
        json!({ "taskId": "vectorize", "kind": "vectorize" }),
    );

    Ok(VectorizeResult {
        svg: output.svg,
        anchor_count: output.anchor_count,
        path_count: output.path_count,
        elapsed_ms,
    })
}

#[tauri::command]
pub fn vectorize_with_overrides(
    palette: Vec<PaletteEntry>,
    width: u32,
    height: u32,
    rle_bytes: Vec<u8>,
    defaults: SmoothingConfig,
    overrides: Vec<RegionOverride>,
) -> AppResult<VectorizeResult> {
    if palette.is_empty() {
        return Err(AppError::InvalidInput("palette is empty".into()));
    }
    if width == 0 || height == 0 {
        return Err(AppError::InvalidInput("zero-sized image".into()));
    }
    let labels: Vec<u8> = rle::decode(&rle_bytes).into_iter().map(|v| v as u8).collect();
    if (labels.len() as u32) != width * height {
        return Err(AppError::InvalidInput(format!(
            "RLE decodes to {} px but width×height = {}",
            labels.len(),
            width * height
        )));
    }
    let mut map: HashMap<u32, SmoothingConfig> = HashMap::with_capacity(overrides.len());
    for o in overrides {
        map.insert(o.region_id, o.config);
    }
    let t0 = std::time::Instant::now();
    let output = core_vectorize_overrides(&labels, width, height, &palette, defaults, &map)?;
    let elapsed_ms = t0.elapsed().as_millis() as u64;
    log::info!(
        "vectorize_with_overrides {}×{}: {} ms · {} paths · {} anchors · {} overrides",
        width, height, elapsed_ms, output.path_count, output.anchor_count, map.len()
    );
    Ok(VectorizeResult {
        svg: output.svg,
        anchor_count: output.anchor_count,
        path_count: output.path_count,
        elapsed_ms,
    })
}

#[tauri::command]
pub fn region_at(
    width: u32,
    height: u32,
    rle_bytes: Vec<u8>,
    x: u32,
    y: u32,
) -> AppResult<Option<u32>> {
    if width == 0 || height == 0 || x >= width || y >= height {
        return Ok(None);
    }
    let labels: Vec<u8> = rle::decode(&rle_bytes).into_iter().map(|v| v as u8).collect();
    if (labels.len() as u32) != width * height {
        return Err(AppError::InvalidInput(format!(
            "RLE decodes to {} px but width×height = {}",
            labels.len(),
            width * height
        )));
    }
    Ok(canonical_region_id(&labels, width, height, x, y))
}

#[tauri::command]
pub fn save_svg(svg: String, target_path: PathBuf, pretty: bool) -> AppResult<()> {
    let body = if pretty { svg_writer::pretty(&svg) } else { svg };
    std::fs::write(&target_path, body)?;
    log::info!("svg written: {}", target_path.display());
    Ok(())
}

#[tauri::command]
pub fn export_png(
    svg: String,
    target_path: PathBuf,
    width: u32,
    height: u32,
) -> AppResult<()> {
    if width == 0 || height == 0 {
        return Err(AppError::InvalidInput("zero target size".into()));
    }
    let opt = usvg::Options::default();
    let tree = usvg::Tree::from_str(&svg, &opt)
        .map_err(|e| AppError::Internal(format!("usvg parse: {e}")))?;
    let mut pixmap = tiny_skia::Pixmap::new(width, height)
        .ok_or_else(|| AppError::Internal("pixmap alloc failed".into()))?;
    let size = tree.size();
    let sx = width as f32 / size.width();
    let sy = height as f32 / size.height();
    let transform = tiny_skia::Transform::from_scale(sx, sy);
    resvg::render(&tree, transform, &mut pixmap.as_mut());
    pixmap
        .save_png(&target_path)
        .map_err(|e| AppError::Internal(format!("png save: {e}")))?;
    log::info!(
        "png written: {} ({}×{})",
        target_path.display(),
        width,
        height
    );
    Ok(())
}
