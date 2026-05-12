//! `.vmproj` manifest and DTOs. Mirrors `docs/PROJECT_FORMAT.md`.
//!
//! All structs use `serde(rename_all = "camelCase")` so the on-the-wire
//! JSON (both on disk in `manifest.json` and across the Tauri IPC
//! boundary) is camelCase, while the Rust fields stay snake_case.

use crate::core::layers::LayerStack;
use crate::core::palette::PaletteEntry;
use serde::{Deserialize, Serialize};

pub const SCHEMA_VERSION: u32 = 1;

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SourceMeta {
    pub filename: String,
    pub width: u32,
    pub height: u32,
    pub format: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub schema: u32,
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub modified_at: String,
    pub app_version: String,
    pub source: SourceMeta,
    /// Last wizard page reached. On load we jump straight there.
    /// Free-form so the frontend's `WizardPage` union can evolve without
    /// breaking deserialisation.
    pub last_page: String,
}

#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SegmentationDto {
    pub width: u32,
    pub height: u32,
    pub region_count: u32,
    pub rle_bytes: Vec<u8>,
}

/// In-memory shape exchanged between the Tauri commands and the
/// frontend store. Everything except `manifest` and `source_path` is
/// optional so partial projects (e.g. only palette computed) round-trip.
#[derive(Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProjectStateDto {
    pub manifest: Manifest,
    /// On save: absolute path the backend reads to embed source.png.
    /// On load: absolute path of the extracted working copy.
    pub source_path: String,
    #[serde(default)]
    pub palette: Vec<PaletteEntry>,
    pub segmentation: Option<SegmentationDto>,
    pub svg: Option<String>,
    #[serde(default)]
    pub layers: LayerStack,
    /// Opaque UI state. The frontend supplies whatever JSON it likes
    /// and we round-trip it verbatim.
    #[serde(default)]
    pub palette_ui: serde_json::Value,
    #[serde(default)]
    pub segmentation_ui: serde_json::Value,
    #[serde(default)]
    pub smoothing_ui: serde_json::Value,
}
