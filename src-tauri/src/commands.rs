use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::Instant;

use chrono::Local;
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::assets::{import_image_from_bytes_in, import_image_from_path_in, ImportImageResult};

use crate::config::{
    allocate_blank_filename_in, default_config_path, expand_tilde, init_workspace_at,
    list_documents_in, read_config_file, read_document_in, resolve_home_dir, save_document_in,
    update_split_ratio_at, update_theme_at, validate_and_save_storage_dir_at, DocumentContent,
    DocumentListItem, DocumentTarget, SaveResult, StorageConfig, WorkspaceInitPayload,
};
use crate::error::{AppError, ErrorCode};

pub struct StartupState {
    pub t0: Instant,
    pub ui_ready_reported: OnceLock<u64>,
}

impl StartupState {
    pub fn new(t0: Instant) -> Self {
        Self {
            t0,
            ui_ready_reported: OnceLock::new(),
        }
    }
}

fn allow_assets_scope(app: &tauri::AppHandle, storage_dir: &Path) {
    let assets_dir = storage_dir.join("assets");
    let target = std::fs::canonicalize(&assets_dir).unwrap_or(assets_dir);
    let _ = app.asset_protocol_scope().allow_directory(&target, true);
}

#[tauri::command]
pub fn init_workspace(app: tauri::AppHandle) -> Result<WorkspaceInitPayload, AppError> {
    let home_dir = resolve_home_dir()?;
    let config_path = default_config_path(&home_dir);
    let payload = init_workspace_at(&config_path, &home_dir)?;
    if payload.is_dir_valid {
        if let Some(cfg) = payload.config.as_ref() {
            let storage_dir = expand_tilde(&cfg.storage_dir, &home_dir);
            allow_assets_scope(&app, &storage_dir);
        }
    }
    Ok(payload)
}

#[tauri::command]
pub fn validate_and_save_storage_dir(
    app: tauri::AppHandle,
    path: String,
) -> Result<StorageConfig, AppError> {
    let home_dir = resolve_home_dir()?;
    let config_path = default_config_path(&home_dir);
    let cfg = validate_and_save_storage_dir_at(&config_path, &home_dir, &path)?;
    let storage_dir = expand_tilde(&cfg.storage_dir, &home_dir);
    allow_assets_scope(&app, &storage_dir);
    Ok(cfg)
}

#[tauri::command]
pub async fn pick_storage_dir(app: tauri::AppHandle) -> Result<Option<String>, AppError> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("选择文档存储文件夹")
            .blocking_pick_folder()
    })
    .await
    .map_err(|err| {
        AppError::new(
            ErrorCode::DIALOG_FAILED,
            format!("无法打开文件夹选择框: {}", err),
        )
    })?;

    match picked {
        None => Ok(None),
        Some(file_path) => {
            let path = file_path.into_path().map_err(|err| {
                AppError::new(
                    ErrorCode::DIALOG_FAILED,
                    format!("无法解析所选文件夹路径: {}", err),
                )
            })?;
            Ok(Some(path.to_string_lossy().into_owned()))
        }
    }
}

fn resolve_configured_storage_dir() -> Result<PathBuf, AppError> {
    let home_dir = resolve_home_dir()?;
    let config_path = default_config_path(&home_dir);
    let cfg = read_config_file(&config_path)?.ok_or_else(|| {
        AppError::new(
            ErrorCode::DIR_NOT_FOUND,
            "尚未配置有效的文档存储文件夹",
        )
    })?;
    Ok(expand_tilde(&cfg.storage_dir, &home_dir))
}

#[tauri::command]
pub fn allocate_blank_filename() -> Result<DocumentTarget, AppError> {
    let storage_dir = resolve_configured_storage_dir()?;
    allocate_blank_filename_in(Path::new(&storage_dir), Local::now())
}

#[tauri::command]
pub fn update_split_ratio(ratio: f64) -> Result<f64, AppError> {
    let home_dir = resolve_home_dir()?;
    let config_path = default_config_path(&home_dir);
    update_split_ratio_at(&config_path, ratio)
}

#[tauri::command]
pub fn update_theme(theme: String) -> Result<String, AppError> {
    let home_dir = resolve_home_dir()?;
    let config_path = default_config_path(&home_dir);
    update_theme_at(&config_path, &theme)
}

#[tauri::command]
pub fn save_document(
    path: String,
    content: String,
    is_first_write: Option<bool>,
) -> Result<SaveResult, AppError> {
    let storage_dir = resolve_configured_storage_dir()?;
    save_document_in(&storage_dir, &path, &content, is_first_write.unwrap_or(false))
}

#[tauri::command]
pub fn list_documents() -> Result<Vec<DocumentListItem>, AppError> {
    let storage_dir = resolve_configured_storage_dir()?;
    list_documents_in(&storage_dir)
}

#[tauri::command]
pub fn read_document(path: String) -> Result<DocumentContent, AppError> {
    let storage_dir = resolve_configured_storage_dir()?;
    read_document_in(&storage_dir, &path)
}

#[tauri::command]
pub fn report_ui_ready(state: State<'_, StartupState>) -> u64 {
    *state.ui_ready_reported.get_or_init(|| {
        let elapsed_ms = state.t0.elapsed().as_millis() as u64;
        eprintln!("[telemetry] cold_start_ms={}", elapsed_ms);
        elapsed_ms
    })
}

#[tauri::command]
pub fn import_image_from_path(
    app: tauri::AppHandle,
    source_path: String,
) -> Result<ImportImageResult, AppError> {
    let storage_dir = resolve_configured_storage_dir()?;
    let result = import_image_from_path_in(&storage_dir, &source_path)?;
    allow_assets_scope(&app, &storage_dir);
    Ok(result)
}

#[tauri::command]
pub fn import_image_from_bytes(
    app: tauri::AppHandle,
    filename_hint: String,
    bytes: Vec<u8>,
) -> Result<ImportImageResult, AppError> {
    let storage_dir = resolve_configured_storage_dir()?;
    let result = import_image_from_bytes_in(&storage_dir, &filename_hint, &bytes)?;
    allow_assets_scope(&app, &storage_dir);
    Ok(result)
}

#[tauri::command]
pub async fn pick_image_file(app: tauri::AppHandle) -> Result<Option<String>, AppError> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("选择图片")
            .add_filter("图片文件", &["png", "jpg", "jpeg", "webp", "gif", "svg"])
            .blocking_pick_file()
    })
    .await
    .map_err(|err| {
        AppError::new(
            ErrorCode::DIALOG_FAILED,
            format!("无法打开图片选择框: {}", err),
        )
    })?;

    match picked {
        None => Ok(None),
        Some(file_path) => {
            let path = file_path.into_path().map_err(|err| {
                AppError::new(
                    ErrorCode::DIALOG_FAILED,
                    format!("无法解析所选图片路径: {}", err),
                )
            })?;
            Ok(Some(path.to_string_lossy().into_owned()))
        }
    }
}
