//! Persistent app-wide settings + shortcuts + maintenance helpers.
//!
//! Both `settings.json` and `shortcuts.json` are stored opaque as in
//! E19's preset blob (DECISIONS 067) — the frontend owns the schema.
//! Maintenance commands (`clear_caches`, `reset_app_data`,
//! `open_app_data_folder`) are grouped here because they all live on
//! the Settings → Advanced section.

use crate::error::{AppError, AppResult};
use serde_json::Value as JsonValue;
use std::path::PathBuf;

fn app_data_dir() -> AppResult<PathBuf> {
    let base = dirs::config_dir()
        .ok_or_else(|| AppError::Internal("no config dir".into()))?;
    let dir = base.join("Vectoria");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

fn settings_path() -> AppResult<PathBuf> {
    Ok(app_data_dir()?.join("settings.json"))
}

fn shortcuts_path() -> AppResult<PathBuf> {
    Ok(app_data_dir()?.join("shortcuts.json"))
}

#[tauri::command]
pub fn load_settings() -> AppResult<JsonValue> {
    let path = settings_path()?;
    if !path.exists() {
        return Ok(JsonValue::Null);
    }
    let bytes = std::fs::read(&path)?;
    Ok(serde_json::from_slice(&bytes).unwrap_or(JsonValue::Null))
}

#[tauri::command]
pub fn save_settings(data: JsonValue) -> AppResult<()> {
    let path = settings_path()?;
    let body = serde_json::to_vec_pretty(&data)
        .map_err(|e| AppError::Internal(format!("settings serialize: {e}")))?;
    std::fs::write(&path, &body)?;
    Ok(())
}

#[tauri::command]
pub fn load_shortcuts() -> AppResult<JsonValue> {
    let path = shortcuts_path()?;
    if !path.exists() {
        return Ok(JsonValue::Null);
    }
    let bytes = std::fs::read(&path)?;
    Ok(serde_json::from_slice(&bytes).unwrap_or(JsonValue::Null))
}

#[tauri::command]
pub fn save_shortcuts(data: JsonValue) -> AppResult<()> {
    let path = shortcuts_path()?;
    let body = serde_json::to_vec_pretty(&data)
        .map_err(|e| AppError::Internal(format!("shortcuts serialize: {e}")))?;
    std::fs::write(&path, &body)?;
    Ok(())
}

/// Returns the absolute path string for the UI to display ("Stored
/// at %APPDATA%\Vectoria…"). Frontend doesn't navigate via this —
/// `open_app_data_folder` below spawns the file manager instead.
#[tauri::command]
pub fn get_app_data_folder() -> AppResult<String> {
    let dir = app_data_dir()?;
    Ok(dir.to_string_lossy().into_owned())
}

/// Reveal `%APPDATA%\Vectoria` in the platform's file manager.
///
/// On Windows we route through `cmd /C start` instead of spawning
/// `explorer.exe` directly — explorer.exe is finicky about how it
/// receives path arguments (forward slashes, missing trailing
/// backslash, environment quirks) and pops a shell-level "location
/// not available" dialog without surfacing an error to the caller.
/// `start ""` hands the path to the shell association table, which
/// is what Windows itself uses for "Show in folder" actions.
#[tauri::command]
pub fn open_app_data_folder() -> AppResult<()> {
    let dir = app_data_dir()?;
    // Belt-and-suspenders: re-assert the dir exists right before the
    // shell call. `app_data_dir()` already does this, but spawn
    // ordering quirks have been seen on shared / synced %APPDATA%.
    std::fs::create_dir_all(&dir)?;
    let path_str = dir
        .to_str()
        .ok_or_else(|| AppError::Internal("non-utf8 app data path".into()))?
        // Force Windows-style separators — `explorer` and `cmd /c
        // start` both reject mixed slashes silently.
        .replace('/', "\\");
    log::info!("revealing folder: {}", path_str);
    #[cfg(target_os = "windows")]
    {
        // `start ""` keeps the first quoted arg as the (empty) window
        // title — without it the path itself gets eaten as the title
        // and `start` just opens a console.
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &path_str])
            .spawn()?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open").arg(&path_str).spawn()?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open").arg(&path_str).spawn()?;
    }
    Ok(())
}

/// Delete cached files (thumbnails today; more in future phases). The
/// settings / shortcuts / recents JSONs are preserved.
#[tauri::command]
pub fn clear_caches() -> AppResult<u64> {
    let dir = app_data_dir()?;
    let mut removed: u64 = 0;
    for entry in std::fs::read_dir(&dir)? {
        let entry = entry?;
        let name = entry.file_name();
        let lossy = name.to_string_lossy();
        let keep = matches!(
            lossy.as_ref(),
            "settings.json" | "shortcuts.json" | "recent.json" | "export_presets.json"
        );
        if keep {
            continue;
        }
        let path = entry.path();
        let meta = entry.file_type()?;
        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        if meta.is_dir() {
            std::fs::remove_dir_all(&path)?;
        } else {
            std::fs::remove_file(&path)?;
        }
        removed += size;
    }
    log::info!("cleared {} B of caches under {}", removed, dir.display());
    Ok(removed)
}

/// Wipe every persisted file under `%APPDATA%\Vectoria`. The caller
/// confirms first via the Settings UI (Kobalte AlertDialog). Returns
/// the count of files removed for the success toast.
#[tauri::command]
pub fn reset_app_data() -> AppResult<u32> {
    let dir = app_data_dir()?;
    let mut removed = 0_u32;
    for entry in std::fs::read_dir(&dir)? {
        let entry = entry?;
        let path = entry.path();
        let meta = entry.file_type()?;
        if meta.is_dir() {
            std::fs::remove_dir_all(&path)?;
        } else {
            std::fs::remove_file(&path)?;
        }
        removed += 1;
    }
    log::warn!("reset_app_data: removed {} entries", removed);
    Ok(removed)
}
