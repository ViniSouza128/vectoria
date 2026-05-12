use crate::core::image::probe;
use crate::error::AppResult;
use serde::Serialize;
use std::path::PathBuf;

#[derive(Serialize)]
pub struct ImageProbe {
    pub path: PathBuf,
    pub width: u32,
    pub height: u32,
    pub color: &'static str,
    pub bytes: u64,
}

#[tauri::command]
pub fn probe_image(path: PathBuf) -> AppResult<ImageProbe> {
    let info = probe::probe(&path)?;
    Ok(ImageProbe {
        path,
        width: info.width,
        height: info.height,
        color: info.color,
        bytes: info.bytes,
    })
}
