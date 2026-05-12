mod commands;
pub mod core;
pub mod error;

pub use error::{AppError, AppResult};

use tauri::{Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    tauri::Builder::default()
        .plugin(tauri_plugin_window_state::Builder::new().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            commands::system::get_app_info,
            commands::system::get_platform_info,
            commands::image::probe_image,
            commands::project::ingest_image,
            commands::project::get_recents,
            commands::project::remove_recent,
            commands::project::clear_recents,
            commands::palette::quantize_palette,
            commands::palette::auto_detect_k,
            commands::segment::run_segmentation,
            commands::vector::vectorize,
            commands::vector::vectorize_with_overrides,
            commands::vector::region_at,
            commands::vector::save_svg,
            commands::vector::export_png,
            commands::project_io::save_project,
            commands::project_io::load_project,
            commands::project_io::get_thumbnail,
            commands::layers::new_layer_id,
            commands::bg_removal::hit_test_path,
            commands::bg_removal::list_vector_paths,
            commands::bg_removal::paths_by_color,
            commands::bg_removal::small_paths,
            commands::bg_removal::remove_paths,
            commands::export::export_to,
            commands::export::load_export_presets,
            commands::export::save_export_presets,
            commands::settings::load_settings,
            commands::settings::save_settings,
            commands::settings::load_shortcuts,
            commands::settings::save_shortcuts,
            commands::settings::get_app_data_folder,
            commands::settings::open_app_data_folder,
            commands::settings::clear_caches,
            commands::settings::reset_app_data,
            commands::system::get_win11_accent,
            commands::batch::start_batch,
            commands::batch::cancel_batch,
        ])
        .setup(|app| {
            let win = app.get_webview_window("main").expect("main window missing");

            #[cfg(target_os = "windows")]
            try_apply_mica(&win);

            // Show the window only after frontend is ready (avoids white flash).
            win.show().ok();
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { .. } = event {
                log::info!("window {} close requested", window.label());
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Vectoria");
}

/// Try Mica first (Win11 22000+), fall back to Acrylic if the system
/// refuses, then silently no-op on older builds. Tauri's effects API
/// itself rejects unsupported effects with a regular `Err`, so the
/// chain doubles as the version check — no extra `GetVersionEx`
/// dance from this side.
#[cfg(target_os = "windows")]
fn try_apply_mica(win: &tauri::WebviewWindow) {
    use tauri::window::{Effect, EffectsBuilder};
    let mica = EffectsBuilder::new().effect(Effect::Mica).build();
    if win.set_effects(Some(mica)).is_ok() {
        log::info!("window effect: Mica");
        return;
    }
    let acrylic = EffectsBuilder::new().effect(Effect::Acrylic).build();
    if win.set_effects(Some(acrylic)).is_ok() {
        log::info!("window effect: Acrylic (Mica fallback)");
        return;
    }
    log::debug!("no translucent effect available (likely Win10 build)");
}
