use crate::error::AppResult;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

const FILE_LIMIT: usize = 15;
const FOLDER_LIMIT: usize = 10;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct RecentFile {
    pub path: PathBuf,
    /// RFC 3339, set on each touch.
    pub last_opened: String,
    pub width: u32,
    pub height: u32,
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct RecentFolder {
    pub path: PathBuf,
    pub last_visited: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Recents {
    pub files: Vec<RecentFile>,
    pub folders: Vec<RecentFolder>,
}

/// `%APPDATA%\Vectoria\recent.json` on Windows, fallback to `~/.config/...`.
pub fn store_path() -> AppResult<PathBuf> {
    let base = dirs::config_dir()
        .ok_or_else(|| crate::error::AppError::Internal("no config dir".into()))?;
    let dir = base.join("Vectoria");
    std::fs::create_dir_all(&dir)?;
    Ok(dir.join("recent.json"))
}

pub fn load() -> AppResult<Recents> {
    let path = store_path()?;
    if !path.exists() {
        return Ok(Recents::default());
    }
    let bytes = std::fs::read(&path)?;
    Ok(serde_json::from_slice(&bytes).unwrap_or_default())
}

pub fn save(r: &Recents) -> AppResult<()> {
    let path = store_path()?;
    let bytes = serde_json::to_vec_pretty(r).map_err(|e| crate::error::AppError::Internal(e.to_string()))?;
    std::fs::write(path, bytes)?;
    Ok(())
}

pub fn touch_file(file: RecentFile) -> AppResult<Recents> {
    let mut r = load()?;
    r.files.retain(|f| f.path != file.path);
    r.files.insert(0, file);
    r.files.truncate(FILE_LIMIT);

    if let Some(parent) = r.files[0].path.parent().map(Path::to_path_buf) {
        let when = r.files[0].last_opened.clone();
        r.folders.retain(|f| f.path != parent);
        r.folders.insert(0, RecentFolder { path: parent, last_visited: when });
        r.folders.truncate(FOLDER_LIMIT);
    }

    save(&r)?;
    Ok(r)
}

pub fn remove_file(path: &Path) -> AppResult<Recents> {
    let mut r = load()?;
    r.files.retain(|f| f.path != path);
    save(&r)?;
    Ok(r)
}

pub fn clear() -> AppResult<Recents> {
    let r = Recents::default();
    save(&r)?;
    Ok(r)
}
