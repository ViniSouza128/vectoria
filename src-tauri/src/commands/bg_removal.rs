use crate::core::vector::{
    hit_test as core_hit_test, list_paths as core_list_paths, paths_by_color as core_paths_by_color,
    paths_smaller_than as core_paths_smaller_than, remove_paths as core_remove_paths, PathInfo,
};
use crate::error::AppResult;

#[tauri::command]
pub fn hit_test_path(svg: String, x: f64, y: f64) -> AppResult<Option<u32>> {
    Ok(core_hit_test(&svg, x, y))
}

#[tauri::command]
pub fn list_vector_paths(svg: String) -> AppResult<Vec<PathInfo>> {
    Ok(core_list_paths(&svg))
}

#[tauri::command]
pub fn paths_by_color(svg: String, hex: String) -> AppResult<Vec<u32>> {
    Ok(core_paths_by_color(&svg, &hex))
}

#[tauri::command]
pub fn small_paths(svg: String, threshold_px2: f64) -> AppResult<Vec<u32>> {
    Ok(core_paths_smaller_than(&svg, threshold_px2))
}

#[tauri::command]
pub fn remove_paths(svg: String, ids: Vec<u32>) -> AppResult<String> {
    Ok(core_remove_paths(&svg, &ids))
}
