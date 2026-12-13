pub mod commands;
pub mod config;
pub mod error;

use std::time::Instant;

use commands::{
    allocate_blank_filename, init_workspace, pick_storage_dir, report_ui_ready,
    validate_and_save_storage_dir, StartupState,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run(t0: Instant) {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(StartupState::new(t0))
        .invoke_handler(tauri::generate_handler![
            init_workspace,
            validate_and_save_storage_dir,
            pick_storage_dir,
            allocate_blank_filename,
            report_ui_ready,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Markdown Cat");
}
