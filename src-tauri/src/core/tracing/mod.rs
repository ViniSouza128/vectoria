pub mod rdp;
pub mod schneider;
pub mod smoothing;
pub mod vtracer_wrap;

pub use smoothing::{
    canonical_region_id, vectorize, vectorize_region, vectorize_with_overrides, SmoothingConfig,
};
