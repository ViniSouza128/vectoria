use crate::core::project::manifest::ProjectStateDto;
use crate::core::project::{load as project_load, save as project_save, thumbnail};
use crate::error::AppResult;
use std::path::PathBuf;

#[tauri::command]
pub fn save_project(target_path: PathBuf, state: ProjectStateDto) -> AppResult<()> {
    project_save::save(&target_path, &state)
}

#[tauri::command]
pub fn load_project(source_path: PathBuf) -> AppResult<ProjectStateDto> {
    project_load::load(&source_path)
}

#[tauri::command]
pub fn get_thumbnail(path: PathBuf) -> AppResult<Vec<u8>> {
    thumbnail::for_path(&path)
}
