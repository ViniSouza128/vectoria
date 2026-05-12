use crate::core::project::{ingest as ingest_core, recent};
use crate::error::AppResult;
use std::path::PathBuf;

#[tauri::command]
pub fn ingest_image(path: PathBuf) -> AppResult<ingest_core::IngestedImage> {
    ingest_core::ingest(path)
}

#[tauri::command]
pub fn get_recents() -> AppResult<recent::Recents> {
    recent::load()
}

#[tauri::command]
pub fn remove_recent(path: PathBuf) -> AppResult<recent::Recents> {
    recent::remove_file(&path)
}

#[tauri::command]
pub fn clear_recents() -> AppResult<recent::Recents> {
    recent::clear()
}
