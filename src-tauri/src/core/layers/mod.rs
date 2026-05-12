//! Layer stack model — shared between Edit Segmentation (Phase 2),
//! Path Smoothing (Phase 3) and the Vector Editor (Phase 4).
//!
//! The stack lives client-side for interactive ops (visibility toggle,
//! opacity drag) and only round-trips to Rust at save time via
//! `core::project::save`. This module is therefore mostly a typed
//! Serde shape, plus a small handful of mutator helpers for the cases
//! where callers want to share logic with the frontend.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum BlendMode {
    #[default]
    Normal,
    Multiply,
    Screen,
    Overlay,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "kebab-case")]
pub enum LayerKind {
    Background,
    Bitmap,
    Segmentation,
    Fills,
    UserEdits,
    #[default]
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Layer {
    pub id: String,
    pub name: String,
    pub visible: bool,
    pub locked: bool,
    pub opacity: f32,
    pub blend: BlendMode,
    pub kind: LayerKind,
}

impl Layer {
    pub fn new(id: String, name: impl Into<String>, kind: LayerKind) -> Self {
        Self {
            id,
            name: name.into(),
            visible: true,
            locked: false,
            opacity: 1.0,
            blend: BlendMode::Normal,
            kind,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LayerStack {
    pub layers: Vec<Layer>,
    pub active_id: Option<String>,
}

impl LayerStack {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add(&mut self, layer: Layer) {
        if self.active_id.is_none() {
            self.active_id = Some(layer.id.clone());
        }
        self.layers.push(layer);
    }

    pub fn remove(&mut self, id: &str) -> Option<Layer> {
        let idx = self.layers.iter().position(|l| l.id == id)?;
        let removed = self.layers.remove(idx);
        if self.active_id.as_deref() == Some(id) {
            self.active_id = self.layers.last().map(|l| l.id.clone());
        }
        Some(removed)
    }

    pub fn reorder(&mut self, from: usize, to: usize) {
        let n = self.layers.len();
        if from >= n || to >= n || from == to {
            return;
        }
        let layer = self.layers.remove(from);
        self.layers.insert(to, layer);
    }

    /// Insert a copy of layer `id` directly above it. Returns the new
    /// layer's index, or None if `id` is unknown.
    pub fn duplicate(&mut self, id: &str, new_id: String) -> Option<usize> {
        let idx = self.layers.iter().position(|l| l.id == id)?;
        let mut clone = self.layers[idx].clone();
        clone.id = new_id;
        clone.name = format!("{} copy", clone.name);
        let new_idx = idx + 1;
        self.layers.insert(new_idx, clone);
        Some(new_idx)
    }

    /// Pops layer `id` and merges its name into the layer immediately
    /// below in the stack. Pixel data merging is the caller's job —
    /// we own only the metadata.
    pub fn merge_down(&mut self, id: &str) -> Option<()> {
        let idx = self.layers.iter().position(|l| l.id == id)?;
        if idx == 0 {
            return None;
        }
        let upper = self.layers.remove(idx);
        let below = self.layers.get_mut(idx - 1)?;
        below.name = format!("{} + {}", below.name, upper.name);
        if self.active_id.as_deref() == Some(id) {
            self.active_id = Some(below.id.clone());
        }
        Some(())
    }

    pub fn find_mut(&mut self, id: &str) -> Option<&mut Layer> {
        self.layers.iter_mut().find(|l| l.id == id)
    }

    pub fn set_visible(&mut self, id: &str, v: bool) {
        if let Some(l) = self.find_mut(id) {
            l.visible = v;
        }
    }
    pub fn set_locked(&mut self, id: &str, v: bool) {
        if let Some(l) = self.find_mut(id) {
            l.locked = v;
        }
    }
    pub fn set_opacity(&mut self, id: &str, v: f32) {
        if let Some(l) = self.find_mut(id) {
            l.opacity = v.clamp(0.0, 1.0);
        }
    }
    pub fn set_blend(&mut self, id: &str, b: BlendMode) {
        if let Some(l) = self.find_mut(id) {
            l.blend = b;
        }
    }
}
