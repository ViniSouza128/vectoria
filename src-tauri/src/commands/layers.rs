use crate::error::AppResult;
use ulid::Ulid;

/// Mint a fresh ULID for a new layer. Layers are otherwise mutated
/// client-side; this command exists so frontend code can share a
/// stable id-generation path with future server-side imports (CLI
/// batch ingest, .vmproj merge, etc.).
#[tauri::command]
pub fn new_layer_id() -> AppResult<String> {
    Ok(Ulid::new().to_string())
}
