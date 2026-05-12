use crate::core::image::probe;
use crate::core::project::recent::{self, RecentFile};
use crate::error::AppResult;
use chrono::Utc;
use serde::Serialize;
use std::path::PathBuf;

#[derive(Debug, Serialize)]
pub struct IngestedImage {
    pub path: PathBuf,
    pub width: u32,
    pub height: u32,
    pub color: &'static str,
    pub bytes: u64,
    /// File: URI usable directly in `<img src="...">` after passing through
    /// `convertFileSrc` on the frontend.
    pub url_like_path: String,
}

pub fn ingest(path: PathBuf) -> AppResult<IngestedImage> {
    let info = probe::probe(&path)?;

    recent::touch_file(RecentFile {
        path: path.clone(),
        last_opened: Utc::now().to_rfc3339(),
        width: info.width,
        height: info.height,
        bytes: info.bytes,
    })?;

    let url_like = path.to_string_lossy().replace('\\', "/");
    Ok(IngestedImage {
        path,
        width: info.width,
        height: info.height,
        color: info.color,
        bytes: info.bytes,
        url_like_path: url_like,
    })
}
