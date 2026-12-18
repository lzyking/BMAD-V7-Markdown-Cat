pub mod assets;
pub mod commands;
pub mod config;
pub mod error;
pub mod pdf_export;
pub mod windows_guard;

use std::time::Instant;

use commands::{
    allocate_blank_filename, check_assets_for_export, export_html, export_pdf,
    import_image_from_bytes, import_image_from_path, init_workspace, list_documents,
    open_external_url, pick_image_file, pick_storage_dir, read_document, report_ui_ready,
    save_document, update_locale, update_split_ratio, update_theme, validate_and_save_storage_dir,
    StartupState,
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
            update_split_ratio,
            update_theme,
            update_locale,
            allocate_blank_filename,
            save_document,
            list_documents,
            read_document,
            report_ui_ready,
            import_image_from_path,
            import_image_from_bytes,
            pick_image_file,
            export_html,
            export_pdf,
            check_assets_for_export,
            open_external_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Markdown Cat");
}
