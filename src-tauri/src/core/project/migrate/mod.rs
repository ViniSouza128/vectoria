//! Schema migrations. Schema 1 is the current writer; no migrations
//! are needed yet. Each future bump lands as `vN_to_vN1.rs` and is
//! invoked from `run()`.

use crate::core::project::manifest::{Manifest, SCHEMA_VERSION};
use crate::error::AppResult;

pub fn run(manifest: &Manifest) -> AppResult<()> {
    // Schema 1 → 1 is a no-op.
    let _ = manifest;
    let _ = SCHEMA_VERSION;
    Ok(())
}
