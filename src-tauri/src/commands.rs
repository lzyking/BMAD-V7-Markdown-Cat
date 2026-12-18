use std::fs::File;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::Instant;

use chrono::Local;
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;

use crate::assets::{
    build_self_contained_html, check_assets_for_export_in, import_image_from_bytes_in,
    import_image_from_path_in, ExportHtmlResult, ImportImageResult,
};

use crate::config::{
    allocate_blank_filename_in, canonicalize_display_path, default_config_path, expand_tilde,
    init_workspace_at, list_documents_in, read_config_file, read_document_in, resolve_home_dir,
    save_document_in, update_locale_at, update_split_ratio_at, update_theme_at,
    validate_and_save_storage_dir_at,
    DocumentContent, DocumentListItem, DocumentTarget, SaveResult, StorageConfig,
    WorkspaceInitPayload,
};
use crate::error::{AppError, ErrorCode};
use crate::pdf_export::export_webview_to_pdf;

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
pub fn update_locale(locale: String) -> Result<String, AppError> {
    let home_dir = resolve_home_dir()?;
    let config_path = default_config_path(&home_dir);
    update_locale_at(&config_path, &locale)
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

fn sanitize_export_html_filename(default_filename: &str) -> String {
    let base = default_filename
        .trim()
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("")
        .trim();
    if base.is_empty() || base == "." || base == ".." {
        return "untitled.html".to_string();
    }
    let lower = base.to_ascii_lowercase();
    if lower.ends_with(".html") || lower.ends_with(".htm") {
        base.to_string()
    } else {
        format!("{}.html", base)
    }
}

#[tauri::command]
pub async fn export_html(
    app: tauri::AppHandle,
    default_filename: String,
    rendered_body_html: String,
    title: String,
    missing_asset_check_paths: Vec<String>,
) -> Result<ExportHtmlResult, AppError> {
    let storage_dir = resolve_configured_storage_dir()?;
    let safe_filename = sanitize_export_html_filename(&default_filename);

    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("导出为 HTML")
            .set_file_name(&safe_filename)
            .add_filter("HTML 文件", &["html", "htm"])
            .blocking_save_file()
    })
    .await
    .map_err(|err| {
        AppError::new(
            ErrorCode::DIALOG_FAILED,
            format!("无法打开 HTML 导出保存框: {}", err),
        )
    })?;

    let Some(file_path) = picked else {
        return Ok(ExportHtmlResult {
            saved_path: None,
            missing_assets: Vec::new(),
        });
    };

    let target_path = file_path.into_path().map_err(|err| {
        AppError::new(
            ErrorCode::DIALOG_FAILED,
            format!("无法解析 HTML 导出路径: {}", err),
        )
    })?;

    let (html, missing_assets) = build_self_contained_html(
        &storage_dir,
        &rendered_body_html,
        &title,
        &missing_asset_check_paths,
    )?;

    let parent_dir = target_path.parent().ok_or_else(|| {
        AppError::new(ErrorCode::EXPORT_FAILED, "无效的 HTML 导出目标目录")
    })?;
    let tmp_path = parent_dir.join(format!(".markdown-cat-export-tmp-{}", Uuid::new_v4()));

    let mut file = File::create(&tmp_path).map_err(|err| {
        AppError::new(
            ErrorCode::EXPORT_FAILED,
            format!("无法创建导出文件 ({}): {}", target_path.display(), err),
        )
    })?;
    if let Err(err) = file.write_all(html.as_bytes()).and_then(|_| file.sync_all()) {
        drop(file);
        let _ = std::fs::remove_file(&tmp_path);
        return Err(AppError::new(
            ErrorCode::EXPORT_FAILED,
            format!("写入 HTML 导出文件失败 ({}): {}", target_path.display(), err),
        ));
    }
    drop(file);

    if let Err(err) = std::fs::rename(&tmp_path, &target_path) {
        let _ = std::fs::remove_file(&tmp_path);
        return Err(AppError::new(
            ErrorCode::EXPORT_FAILED,
            format!("保存 HTML 导出文件失败 ({}): {}", target_path.display(), err),
        ));
    }

    let display_path = canonicalize_display_path(&target_path)
        .unwrap_or_else(|_| target_path.to_string_lossy().into_owned());

    Ok(ExportHtmlResult {
        saved_path: Some(display_path),
        missing_assets,
    })
}

#[tauri::command]
pub fn check_assets_for_export(asset_rel_paths: Vec<String>) -> Result<Vec<String>, AppError> {
    let storage_dir = resolve_configured_storage_dir()?;
    check_assets_for_export_in(&storage_dir, &asset_rel_paths)
}

fn sanitize_export_pdf_filename(default_filename: &str) -> String {
    let base = default_filename
        .trim()
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("")
        .trim();
    if base.is_empty() || base == "." || base == ".." {
        return "untitled.pdf".to_string();
    }
    if base.to_ascii_lowercase().ends_with(".pdf") {
        base.to_string()
    } else {
        format!("{}.pdf", base)
    }
}

#[tauri::command]
pub async fn export_pdf(
    app: tauri::AppHandle,
    webview: tauri::WebviewWindow,
    default_filename: String,
) -> Result<Option<String>, AppError> {
    let safe_filename = sanitize_export_pdf_filename(&default_filename);

    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("导出为 PDF")
            .set_file_name(&safe_filename)
            .add_filter("PDF 文件", &["pdf"])
            .blocking_save_file()
    })
    .await
    .map_err(|err| {
        AppError::new(
            ErrorCode::DIALOG_FAILED,
            format!("无法打开 PDF 导出保存框: {}", err),
        )
    })?;

    let Some(file_path) = picked else {
        return Ok(None);
    };

    let target_path = file_path.into_path().map_err(|err| {
        AppError::new(
            ErrorCode::DIALOG_FAILED,
            format!("无法解析 PDF 导出路径: {}", err),
        )
    })?;

    export_webview_to_pdf(&webview, &target_path).await?;

    let display_path = canonicalize_display_path(&target_path)
        .unwrap_or_else(|_| target_path.to_string_lossy().into_owned());

    Ok(Some(display_path))
}

const MAX_EXTERNAL_URL_LEN: usize = 8192;

pub fn validate_external_url(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_EXTERNAL_URL_LEN {
        return Err(AppError::new(
            ErrorCode::INVALID_PATH,
            "无效的外部链接",
        ));
    }
    if trimmed.chars().any(|ch| ch.is_control()) {
        return Err(AppError::new(
            ErrorCode::INVALID_PATH,
            "外部链接包含非法控制字符",
        ));
    }

    let lower = trimmed.to_ascii_lowercase();
    let rest = if let Some(r) = lower.strip_prefix("https://") {
        r
    } else if let Some(r) = lower.strip_prefix("http://") {
        r
    } else if let Some(r) = lower.strip_prefix("mailto:") {
        r
    } else if let Some(r) = lower.strip_prefix("tel:") {
        r
    } else {
        return Err(AppError::new(
            ErrorCode::INVALID_PATH,
            "仅支持 http、https、mailto 或 tel 链接",
        ));
    };

    if rest.is_empty() {
        return Err(AppError::new(
            ErrorCode::INVALID_PATH,
            "外部链接地址不完整",
        ));
    }

    Ok(trimmed.to_string())
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), AppError> {
    let validated = validate_external_url(&url)?;

    #[cfg(target_os = "macos")]
    let spawn_res = std::process::Command::new("open").arg(&validated).spawn();

    #[cfg(target_os = "windows")]
    let spawn_res = std::process::Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", &validated])
        .spawn();

    #[cfg(all(unix, not(target_os = "macos")))]
    let spawn_res = std::process::Command::new("xdg-open")
        .arg(&validated)
        .spawn();

    spawn_res.map(|_| ()).map_err(|err| {
        AppError::new(
            ErrorCode::DIALOG_FAILED,
            format!("无法打开外部链接: {}", err),
        )
    })
}

#[cfg(test)]
mod tests {
    use super::validate_external_url;

    #[test]
    fn validate_external_url_allows_safe_schemes() {
        assert_eq!(
            validate_external_url("  https://www.baidu.com/link?a=1&b=2  ").unwrap(),
            "https://www.baidu.com/link?a=1&b=2"
        );
        assert_eq!(
            validate_external_url("HTTP://example.com").unwrap(),
            "HTTP://example.com"
        );
        assert_eq!(
            validate_external_url("mailto:user@example.com").unwrap(),
            "mailto:user@example.com"
        );
        assert_eq!(
            validate_external_url("tel:+8613800138000").unwrap(),
            "tel:+8613800138000"
        );
    }

    #[test]
    fn validate_external_url_blocks_unsafe_or_malformed_urls() {
        assert!(validate_external_url("").is_err());
        assert!(validate_external_url("   ").is_err());
        assert!(validate_external_url("https://").is_err());
        assert!(validate_external_url("javascript:alert(1)").is_err());
        assert!(validate_external_url("file:///etc/passwd").is_err());
        assert!(validate_external_url("./assets/1.png").is_err());
        assert!(validate_external_url("https://example.com\nopen").is_err());
    }
}
