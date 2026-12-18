use std::collections::BTreeMap;
use std::ffi::OsStr;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

static CONFIG_MUTEX: Mutex<()> = Mutex::new(());
static DOC_NAMING_MUTEX: Mutex<()> = Mutex::new(());

use chrono::{DateTime, Local};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, ErrorCode};

pub const MIN_SPLIT_RATIO: f64 = 0.25;
pub const MAX_SPLIT_RATIO: f64 = 0.75;
pub const DEFAULT_SPLIT_RATIO: f64 = 0.5;
pub const CONFIG_VERSION: u32 = 1;
pub const DEFAULT_THEME: &str = "obsidian";
pub const DEFAULT_LOCALE: &str = "zh-CN";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct StorageConfig {
    pub version: u32,
    pub storage_dir: String,
    pub split_ratio: f64,
    #[serde(flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
}

impl StorageConfig {
    pub fn clamp_split_ratio(ratio: f64) -> f64 {
        if !ratio.is_finite() {
            DEFAULT_SPLIT_RATIO
        } else {
            ratio.clamp(MIN_SPLIT_RATIO, MAX_SPLIT_RATIO)
        }
    }

    pub fn normalized(mut self) -> Self {
        self.split_ratio = Self::clamp_split_ratio(self.split_ratio);
        self
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WorkspaceInitPayload {
    pub config: Option<StorageConfig>,
    pub default_dir: String,
    pub is_dir_valid: bool,
    pub validation_error: Option<AppError>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DocumentTarget {
    pub filename: String,
    pub full_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SaveResult {
    pub full_path: String,
    pub mtime_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DocumentListItem {
    pub filename: String,
    pub full_path: String,
    pub mtime_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DocumentContent {
    pub filename: String,
    pub full_path: String,
    pub content: String,
    pub mtime_ms: u64,
}

pub fn resolve_home_dir() -> Result<PathBuf, AppError> {
    #[cfg(windows)]
    let home = std::env::var_os("USERPROFILE");
    #[cfg(not(windows))]
    let home = std::env::var_os("HOME");

    home.map(PathBuf::from).ok_or_else(|| {
        AppError::new(
            ErrorCode::CONFIG_READ_FAILED,
            "无法解析当前用户主目录路径",
        )
    })
}

pub fn default_config_path(home_dir: &Path) -> PathBuf {
    home_dir.join(".markdown-cat").join("config.json")
}

pub fn default_storage_dir(home_dir: &Path) -> PathBuf {
    home_dir.join("Documents").join("MarkdownCat")
}

/// Strips Windows `\\?\` verbatim and `\\?\UNC\` prefixes from canonicalized paths
/// so stored `storage_dir` values remain human-readable (e.g. `C:\Users\Alice\...`).
pub fn normalize_windows_verbatim_str(raw: &str) -> String {
    if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        return format!(r"\\{}", rest);
    }
    if let Some(rest) = raw.strip_prefix(r"\\?\") {
        let bytes = rest.as_bytes();
        if bytes.len() >= 3
            && bytes[0].is_ascii_alphabetic()
            && bytes[1] == b':'
            && (bytes[2] == b'\\' || bytes[2] == b'/')
        {
            return rest.to_string();
        }
    }
    raw.to_string()
}

/// Canonicalizes `path` and normalizes any Windows verbatim `\\?\` drive/UNC prefix.
pub fn canonicalize_display_path(path: &Path) -> std::io::Result<String> {
    let canonical = fs::canonicalize(path)?;
    Ok(normalize_windows_verbatim_str(&canonical.to_string_lossy()))
}

pub fn expand_tilde(raw: &str, home_dir: &Path) -> PathBuf {
    let trimmed = raw.trim();
    if trimmed == "~" {
        return home_dir.to_path_buf();
    }
    if let Some(rest) = trimmed.strip_prefix("~/").or_else(|| trimmed.strip_prefix("~\\")) {
        return home_dir.join(rest);
    }
    PathBuf::from(trimmed)
}

pub fn probe_dir_writable(dir: &Path) -> Result<(), AppError> {
    if !dir.exists() || !dir.is_dir() {
        return Err(AppError::new(
            ErrorCode::DIR_NOT_FOUND,
            format!("存储文件夹不存在: {}", dir.display()),
        ));
    }

    let probe_path = dir.join(format!(".markdown-cat-probe-{}", Uuid::new_v4()));
    let mut file = File::create(&probe_path).map_err(|err| {
        AppError::new(
            ErrorCode::DIR_NOT_WRITABLE,
            format!("该目录无写入权限 ({}): {}", dir.display(), err),
        )
    })?;

    if let Err(err) = file.write_all(b"probe").and_then(|_| file.sync_all()) {
        drop(file);
        let _ = fs::remove_file(&probe_path);
        return Err(AppError::new(
            ErrorCode::DIR_NOT_WRITABLE,
            format!("该目录无法完成写入校验 ({}): {}", dir.display(), err),
        ));
    }
    drop(file);

    fs::remove_file(&probe_path).map_err(|err| {
        AppError::new(
            ErrorCode::DIR_NOT_WRITABLE,
            format!("该目录无法清理校验临时文件 ({}): {}", dir.display(), err),
        )
    })?;

    Ok(())
}

pub fn read_config_file(config_path: &Path) -> Result<Option<StorageConfig>, AppError> {
    if !config_path.exists() {
        return Ok(None);
    }

    let raw = fs::read_to_string(config_path).map_err(|err| {
        AppError::new(
            ErrorCode::CONFIG_READ_FAILED,
            format!("读取配置文件失败: {}", err),
        )
    })?;

    let parsed: StorageConfig = serde_json::from_str(&raw).map_err(|err| {
        AppError::new(
            ErrorCode::CONFIG_READ_FAILED,
            format!("配置文件格式损坏，请重新选择存储文件夹: {}", err),
        )
    })?;

    Ok(Some(parsed.normalized()))
}

pub fn write_config_atomic(config_path: &Path, config: &StorageConfig) -> Result<(), AppError> {
    let parent = config_path.parent().ok_or_else(|| {
        AppError::new(
            ErrorCode::CONFIG_WRITE_FAILED,
            "配置文件路径缺少父目录",
        )
    })?;

    fs::create_dir_all(parent).map_err(|err| {
        AppError::new(
            ErrorCode::CONFIG_WRITE_FAILED,
            format!("无法创建配置目录: {}", err),
        )
    })?;

    let normalized = config.clone().normalized();
    let json = serde_json::to_string_pretty(&normalized).map_err(|err| {
        AppError::new(
            ErrorCode::CONFIG_WRITE_FAILED,
            format!("序列化配置失败: {}", err),
        )
    })?;

    let tmp_path = parent.join(format!(".config.json.tmp-{}", Uuid::new_v4()));
    let mut file = File::create(&tmp_path).map_err(|err| {
        AppError::new(
            ErrorCode::CONFIG_WRITE_FAILED,
            format!("创建配置临时文件失败: {}", err),
        )
    })?;

    if let Err(err) = file
        .write_all(json.as_bytes())
        .and_then(|_| file.write_all(b"\n"))
        .and_then(|_| file.sync_all())
    {
        drop(file);
        let _ = fs::remove_file(&tmp_path);
        return Err(AppError::new(
            ErrorCode::CONFIG_WRITE_FAILED,
            format!("写入配置临时文件失败: {}", err),
        ));
    }
    drop(file);

    fs::rename(&tmp_path, config_path).map_err(|err| {
        let _ = fs::remove_file(&tmp_path);
        AppError::new(
            ErrorCode::CONFIG_WRITE_FAILED,
            format!("原子更新配置文件失败: {}", err),
        )
    })?;

    Ok(())
}

pub fn init_workspace_at(
    config_path: &Path,
    home_dir: &Path,
) -> Result<WorkspaceInitPayload, AppError> {
    let default_dir = normalize_windows_verbatim_str(&default_storage_dir(home_dir).to_string_lossy());

    match read_config_file(config_path) {
        Ok(None) => Ok(WorkspaceInitPayload {
            config: None,
            default_dir,
            is_dir_valid: false,
            validation_error: None,
        }),
        Err(err) => Ok(WorkspaceInitPayload {
            config: None,
            default_dir,
            is_dir_valid: false,
            validation_error: Some(err),
        }),
        Ok(Some(cfg)) => {
            let expanded = expand_tilde(&cfg.storage_dir, home_dir);
            match probe_dir_writable(&expanded) {
                Ok(()) => Ok(WorkspaceInitPayload {
                    config: Some(cfg),
                    default_dir,
                    is_dir_valid: true,
                    validation_error: None,
                }),
                Err(err) => Ok(WorkspaceInitPayload {
                    config: Some(cfg),
                    default_dir,
                    is_dir_valid: false,
                    validation_error: Some(err),
                }),
            }
        }
    }
}

pub fn validate_and_save_storage_dir_at(
    config_path: &Path,
    home_dir: &Path,
    raw_path: &str,
) -> Result<StorageConfig, AppError> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err(AppError::new(
            ErrorCode::INVALID_PATH,
            "存储路径不能为空",
        ));
    }

    let target = expand_tilde(trimmed, home_dir);
    let default_dir = default_storage_dir(home_dir);

    if !target.exists() {
        if target == default_dir {
            fs::create_dir_all(&target).map_err(|err| {
                AppError::new(
                    ErrorCode::DIR_NOT_WRITABLE,
                    format!("无法创建默认存储文件夹 ({}): {}", target.display(), err),
                )
            })?;
        } else {
            return Err(AppError::new(
                ErrorCode::DIR_NOT_FOUND,
                format!("所选文件夹不存在: {}", target.display()),
            ));
        }
    }

    probe_dir_writable(&target)?;

    let canonical_str = canonicalize_display_path(&target).map_err(|err| {
        AppError::new(
            ErrorCode::DIR_NOT_FOUND,
            format!("无法解析存储文件夹路径 ({}): {}", target.display(), err),
        )
    })?;

    let _guard = CONFIG_MUTEX.lock().unwrap_or_else(|e| e.into_inner());

    // Preserve unknown fields (and split_ratio) if existing config is readable.
    let existing = read_config_file(config_path).ok().flatten();
    let next_config = match existing {
        Some(mut prev) => {
            prev.version = CONFIG_VERSION;
            prev.storage_dir = canonical_str;
            prev.normalized()
        }
        None => StorageConfig {
            version: CONFIG_VERSION,
            storage_dir: canonical_str,
            split_ratio: DEFAULT_SPLIT_RATIO,
            extra: BTreeMap::new(),
        },
    };

    write_config_atomic(config_path, &next_config)?;
    Ok(next_config)
}

pub fn update_split_ratio_at(config_path: &Path, ratio: f64) -> Result<f64, AppError> {
    let clamped = StorageConfig::clamp_split_ratio(ratio);
    let _guard = CONFIG_MUTEX.lock().unwrap_or_else(|e| e.into_inner());

    let mut cfg = read_config_file(config_path)?.ok_or_else(|| {
        AppError::new(
            ErrorCode::CONFIG_READ_FAILED,
            "尚未配置有效的文档存储文件夹",
        )
    })?;
    cfg.split_ratio = clamped;
    write_config_atomic(config_path, &cfg)?;
    Ok(clamped)
}

pub fn normalize_theme_id(theme: &str) -> &'static str {
    match theme {
        "obsidian" => "obsidian",
        "graphite" => "graphite",
        "paper" => "paper",
        _ => DEFAULT_THEME,
    }
}

pub fn update_theme_at(config_path: &Path, theme: &str) -> Result<String, AppError> {
    let normalized = normalize_theme_id(theme).to_string();
    let _guard = CONFIG_MUTEX.lock().unwrap_or_else(|e| e.into_inner());

    let mut cfg = read_config_file(config_path)?.ok_or_else(|| {
        AppError::new(
            ErrorCode::CONFIG_READ_FAILED,
            "尚未配置有效的文档存储文件夹",
        )
    })?;
    cfg.extra.insert(
        "theme".to_string(),
        serde_json::Value::String(normalized.clone()),
    );
    write_config_atomic(config_path, &cfg)?;
    Ok(normalized)
}

pub fn normalize_locale_id(locale: &str) -> &'static str {
    match locale {
        "zh-CN" => "zh-CN",
        "en-US" => "en-US",
        _ => DEFAULT_LOCALE,
    }
}

pub fn update_locale_at(config_path: &Path, locale: &str) -> Result<String, AppError> {
    let normalized = normalize_locale_id(locale).to_string();
    let _guard = CONFIG_MUTEX.lock().unwrap_or_else(|e| e.into_inner());

    let mut cfg = read_config_file(config_path)?.ok_or_else(|| {
        AppError::new(
            ErrorCode::CONFIG_READ_FAILED,
            "尚未配置有效的文档存储文件夹",
        )
    })?;
    cfg.extra.insert(
        "locale".to_string(),
        serde_json::Value::String(normalized.clone()),
    );
    write_config_atomic(config_path, &cfg)?;
    Ok(normalized)
}

fn map_write_err(err: std::io::Error, path: &Path) -> AppError {
    if err.kind() == std::io::ErrorKind::PermissionDenied {
        AppError::new(
            ErrorCode::DIR_NOT_WRITABLE,
            format!("该目录无写入权限 ({}): {}", path.display(), err),
        )
    } else {
        AppError::new(
            ErrorCode::FILE_WRITE_FAILED,
            format!("写入文件失败 ({}): {}", path.display(), err),
        )
    }
}

fn validate_doc_path(raw_path: &str, canonical_dir: &Path) -> Result<(PathBuf, String), AppError> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err(AppError::new(ErrorCode::INVALID_PATH, "文档路径不能为空"));
    }

    let target = Path::new(trimmed);
    if !target.is_absolute()
        || target
            .components()
            .any(|c| matches!(c, Component::ParentDir))
    {
        return Err(AppError::new(
            ErrorCode::INVALID_PATH,
            format!("非法的文档路径: {}", raw_path),
        ));
    }

    if target.extension() != Some(OsStr::new("md")) {
        return Err(AppError::new(
            ErrorCode::INVALID_PATH,
            "仅允许保存 .md 扩展名文件",
        ));
    }

    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| AppError::new(ErrorCode::INVALID_PATH, "无效的文件名"))?;
    if file_name.starts_with('.') || target.file_stem().map_or(true, |s| s.is_empty()) {
        return Err(AppError::new(
            ErrorCode::INVALID_PATH,
            "不允许使用隐藏或空文件名",
        ));
    }

    let parent = target
        .parent()
        .ok_or_else(|| AppError::new(ErrorCode::INVALID_PATH, "文档路径缺少父目录"))?;
    let canonical_parent = fs::canonicalize(parent).map_err(|_| {
        AppError::new(
            ErrorCode::INVALID_PATH,
            "文档路径不在当前存储文件夹内",
        )
    })?;
    if canonical_parent != canonical_dir {
        return Err(AppError::new(
            ErrorCode::INVALID_PATH,
            "文档路径超出当前存储文件夹范围",
        ));
    }

    if target.exists() {
        if target.is_dir() {
            return Err(AppError::new(
                ErrorCode::INVALID_PATH,
                "目标路径是一个文件夹",
            ));
        }
        let canonical_target = fs::canonicalize(target).map_err(|_| {
            AppError::new(ErrorCode::INVALID_PATH, "无法解析目标文档路径")
        })?;
        if canonical_target.parent() != Some(canonical_dir) {
            return Err(AppError::new(
                ErrorCode::INVALID_PATH,
                "文档符号链接超出当前存储文件夹范围",
            ));
        }
    }

    let stem = target
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_string();

    Ok((canonical_dir.join(file_name), stem))
}

fn system_time_to_ms(t: std::io::Result<std::time::SystemTime>) -> u64 {
    t.ok()
        .and_then(|st| st.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn resolve_canonical_storage_dir(storage_dir: &Path) -> Result<PathBuf, AppError> {
    if !storage_dir.exists() || !storage_dir.is_dir() {
        return Err(AppError::new(
            ErrorCode::DIR_NOT_FOUND,
            format!("存储文件夹不存在: {}", storage_dir.display()),
        ));
    }

    fs::canonicalize(storage_dir).map_err(|err| {
        AppError::new(
            ErrorCode::DIR_NOT_FOUND,
            format!("无法解析存储文件夹路径: {}", err),
        )
    })
}

fn precheck_doc_path(raw_path: &str) -> Result<(), AppError> {
    let trimmed = raw_path.trim();
    let pre_path = Path::new(trimmed);
    if trimmed.is_empty()
        || !pre_path.is_absolute()
        || pre_path
            .components()
            .any(|c| matches!(c, Component::ParentDir))
        || pre_path.extension() != Some(OsStr::new("md"))
    {
        return Err(AppError::new(
            ErrorCode::INVALID_PATH,
            format!("非法的文档路径: {}", raw_path),
        ));
    }
    Ok(())
}

pub fn save_document_in(
    storage_dir: &Path,
    raw_path: &str,
    content: &str,
    is_first_write: bool,
) -> Result<SaveResult, AppError> {
    // Reject obvious traversal or bad extension before checking storage_dir
    precheck_doc_path(raw_path)?;
    let canonical_dir = resolve_canonical_storage_dir(storage_dir)?;

    let (target_path, base_stem) = validate_doc_path(raw_path, &canonical_dir)?;

    let tmp_path = canonical_dir.join(format!(".markdown-cat-tmp-{}", Uuid::new_v4()));
    let mut file = File::create(&tmp_path).map_err(|err| map_write_err(err, &canonical_dir))?;

    if let Err(err) = file
        .write_all(content.as_bytes())
        .and_then(|_| file.sync_all())
    {
        drop(file);
        let _ = fs::remove_file(&tmp_path);
        return Err(map_write_err(err, &tmp_path));
    }
    drop(file);

    let final_path = if is_first_write {
        let _guard = DOC_NAMING_MUTEX.lock().unwrap_or_else(|e| e.into_inner());
        let mut counter: u32 = 0;
        loop {
            let candidate_name = if counter == 0 {
                format!("{}.md", base_stem)
            } else {
                format!("{}-{}.md", base_stem, counter)
            };
            let candidate_path = canonical_dir.join(&candidate_name);
            match fs::hard_link(&tmp_path, &candidate_path) {
                Ok(()) => {
                    let _ = fs::remove_file(&tmp_path);
                    break candidate_path;
                }
                Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {
                    counter += 1;
                }
                Err(err) if err.kind() == std::io::ErrorKind::Unsupported => {
                    // Fallback for filesystems without hard_link (e.g. exFAT/FAT32)
                    match OpenOptions::new()
                        .write(true)
                        .create_new(true)
                        .open(&candidate_path)
                    {
                        Ok(placeholder) => {
                            drop(placeholder);
                            if let Err(rename_err) = fs::rename(&tmp_path, &candidate_path) {
                                let _ = fs::remove_file(&candidate_path);
                                let _ = fs::remove_file(&tmp_path);
                                return Err(map_write_err(rename_err, &candidate_path));
                            }
                            break candidate_path;
                        }
                        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                            counter += 1;
                        }
                        Err(e) => {
                            let _ = fs::remove_file(&tmp_path);
                            return Err(map_write_err(e, &candidate_path));
                        }
                    }
                }
                Err(err) => {
                    let _ = fs::remove_file(&tmp_path);
                    return Err(map_write_err(err, &candidate_path));
                }
            }
        }
    } else {
        if let Err(err) = fs::rename(&tmp_path, &target_path) {
            let _ = fs::remove_file(&tmp_path);
            return Err(map_write_err(err, &target_path));
        }
        target_path
    };

    let mtime_ms = system_time_to_ms(fs::metadata(&final_path).and_then(|m| m.modified()));

    Ok(SaveResult {
        full_path: final_path.to_string_lossy().into_owned(),
        mtime_ms,
    })
}

pub fn allocate_blank_filename_in(
    storage_dir: &Path,
    now: DateTime<Local>,
) -> Result<DocumentTarget, AppError> {
    let canonical_dir = resolve_canonical_storage_dir(storage_dir)?;

    let stem = now.format("%Y%m%d-%H%M%S").to_string();
    let mut candidate = format!("{}.md", stem);
    let mut counter: u32 = 1;

    while canonical_dir.join(&candidate).exists() {
        candidate = format!("{}-{}.md", stem, counter);
        counter += 1;
    }

    let full_path = canonical_dir.join(&candidate).to_string_lossy().into_owned();
    Ok(DocumentTarget {
        filename: candidate,
        full_path,
    })
}

pub fn list_documents_in(storage_dir: &Path) -> Result<Vec<DocumentListItem>, AppError> {
    let canonical_dir = resolve_canonical_storage_dir(storage_dir)?;
    let entries = fs::read_dir(&canonical_dir).map_err(|err| {
        AppError::new(
            ErrorCode::FILE_READ_FAILED,
            format!("无法读取存储文件夹 ({}): {}", canonical_dir.display(), err),
        )
    })?;

    let mut items = Vec::new();
    for entry_res in entries {
        let Ok(entry) = entry_res else { continue };
        let Some(filename) = entry.file_name().to_str().map(str::to_string) else {
            continue;
        };
        if filename.starts_with('.') {
            continue;
        }
        let path = entry.path();
        if path.extension() != Some(OsStr::new("md")) {
            continue;
        }
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_dir() {
            continue;
        }

        let mtime_ms = if meta.file_type().is_symlink() {
            let Ok(canonical_target) = fs::canonicalize(&path) else {
                continue;
            };
            if canonical_target.parent() != Some(&canonical_dir) {
                continue;
            }
            let Ok(target_meta) = fs::metadata(&canonical_target) else {
                continue;
            };
            if target_meta.is_dir() {
                continue;
            }
            system_time_to_ms(target_meta.modified())
        } else if meta.is_file() {
            system_time_to_ms(meta.modified())
        } else {
            continue;
        };

        items.push(DocumentListItem {
            full_path: canonical_dir.join(&filename).to_string_lossy().into_owned(),
            filename,
            mtime_ms,
        });
    }

    items.sort_by(|a, b| {
        b.mtime_ms
            .cmp(&a.mtime_ms)
            .then_with(|| a.filename.cmp(&b.filename))
    });
    Ok(items)
}

pub fn read_document_in(storage_dir: &Path, raw_path: &str) -> Result<DocumentContent, AppError> {
    precheck_doc_path(raw_path)?;
    let canonical_dir = resolve_canonical_storage_dir(storage_dir)?;
    let (target_path, _stem) = validate_doc_path(raw_path, &canonical_dir)?;

    let link_meta = fs::symlink_metadata(&target_path).map_err(|err| {
        if err.kind() == std::io::ErrorKind::NotFound {
            AppError::new(
                ErrorCode::FILE_NOT_FOUND,
                format!("文档不存在: {}", target_path.display()),
            )
        } else {
            AppError::new(
                ErrorCode::FILE_READ_FAILED,
                format!("无法读取文档信息 ({}): {}", target_path.display(), err),
            )
        }
    })?;

    if link_meta.file_type().is_dir() {
        return Err(AppError::new(
            ErrorCode::INVALID_PATH,
            "目标路径是一个文件夹",
        ));
    }

    if link_meta.file_type().is_symlink() {
        let canonical_target = fs::canonicalize(&target_path).map_err(|_| {
            AppError::new(ErrorCode::INVALID_PATH, "文档符号链接无效或已损坏")
        })?;
        if canonical_target.parent() != Some(&canonical_dir) {
            return Err(AppError::new(
                ErrorCode::INVALID_PATH,
                "文档符号链接超出当前存储文件夹范围",
            ));
        }
        let target_meta = fs::metadata(&canonical_target).map_err(|err| {
            AppError::new(
                ErrorCode::FILE_READ_FAILED,
                format!("无法读取文档信息 ({}): {}", target_path.display(), err),
            )
        })?;
        if target_meta.is_dir() {
            return Err(AppError::new(
                ErrorCode::INVALID_PATH,
                "目标路径是一个文件夹",
            ));
        }
    }

    let content = fs::read_to_string(&target_path).map_err(|err| {
        if err.kind() == std::io::ErrorKind::NotFound {
            AppError::new(
                ErrorCode::FILE_NOT_FOUND,
                format!("文档不存在: {}", target_path.display()),
            )
        } else {
            AppError::new(
                ErrorCode::FILE_READ_FAILED,
                format!("读取文档失败 ({}): {}", target_path.display(), err),
            )
        }
    })?;

    let mtime_ms = system_time_to_ms(fs::metadata(&target_path).and_then(|m| m.modified()));
    let filename = target_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_string();

    Ok(DocumentContent {
        filename,
        full_path: target_path.to_string_lossy().into_owned(),
        content,
        mtime_ms,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;
    #[cfg(unix)]
    use std::os::unix::fs::PermissionsExt;
    use tempfile::TempDir;

    #[test]
    fn fresh_launch_without_config_returns_invalid_with_default_dir() {
        let tmp = TempDir::new().unwrap();
        let home = tmp.path();
        let cfg_path = default_config_path(home);

        let res = init_workspace_at(&cfg_path, home).unwrap();
        assert!(!res.is_dir_valid);
        assert!(res.config.is_none());
        assert!(res.validation_error.is_none());
        assert_eq!(
            res.default_dir,
            default_storage_dir(home).to_string_lossy()
        );
    }

    #[test]
    fn deleted_configured_folder_returns_dir_not_found() {
        let tmp = TempDir::new().unwrap();
        let home = tmp.path();
        let cfg_path = default_config_path(home);
        let missing_dir = home.join("DeletedNotes");

        let mut extra = BTreeMap::new();
        extra.insert(
            "theme".to_string(),
            serde_json::Value::String("midnight-graphite".to_string()),
        );
        let cfg = StorageConfig {
            version: 1,
            storage_dir: missing_dir.to_string_lossy().into_owned(),
            split_ratio: 0.6,
            extra,
        };
        write_config_atomic(&cfg_path, &cfg).unwrap();

        let res = init_workspace_at(&cfg_path, home).unwrap();
        assert!(!res.is_dir_valid);
        let err = res.validation_error.expect("expected DIR_NOT_FOUND");
        assert_eq!(err.code, ErrorCode::DIR_NOT_FOUND);
    }

    #[test]
    fn corrupted_config_returns_config_read_failed() {
        let tmp = TempDir::new().unwrap();
        let home = tmp.path();
        let cfg_path = default_config_path(home);
        fs::create_dir_all(cfg_path.parent().unwrap()).unwrap();
        fs::write(&cfg_path, "{ not valid json").unwrap();

        let res = init_workspace_at(&cfg_path, home).unwrap();
        assert!(!res.is_dir_valid);
        assert!(res.config.is_none());
        let err = res.validation_error.expect("expected CONFIG_READ_FAILED");
        assert_eq!(err.code, ErrorCode::CONFIG_READ_FAILED);
    }

    #[test]
    fn valid_existing_config_with_tilde_returns_is_dir_valid_true() {
        let tmp = TempDir::new().unwrap();
        let home = tmp.path();
        let cfg_path = default_config_path(home);
        let notes_dir = home.join("Notes");
        fs::create_dir_all(&notes_dir).unwrap();

        let cfg = StorageConfig {
            version: 1,
            storage_dir: "~/Notes".to_string(),
            split_ratio: 0.6,
            extra: BTreeMap::new(),
        };
        write_config_atomic(&cfg_path, &cfg).unwrap();

        let res = init_workspace_at(&cfg_path, home).unwrap();
        assert!(res.is_dir_valid);
        assert!(res.validation_error.is_none());
        let loaded = res.config.expect("expected valid config");
        assert_eq!(loaded.split_ratio, 0.6);
        assert_eq!(loaded.storage_dir, "~/Notes");
    }

    #[cfg(unix)]
    #[test]
    fn read_only_folder_fails_probe_and_does_not_overwrite_config() {
        let tmp = TempDir::new().unwrap();
        let home = tmp.path();
        let cfg_path = default_config_path(home);
        let valid_dir = home.join("ValidNotes");
        fs::create_dir_all(&valid_dir).unwrap();

        let saved = validate_and_save_storage_dir_at(
            &cfg_path,
            home,
            &valid_dir.to_string_lossy(),
        )
        .unwrap();

        let ro_dir = home.join("ReadOnlyNotes");
        fs::create_dir_all(&ro_dir).unwrap();
        let mut perms = fs::metadata(&ro_dir).unwrap().permissions();
        perms.set_mode(0o555);
        fs::set_permissions(&ro_dir, perms).unwrap();

        let err = validate_and_save_storage_dir_at(
            &cfg_path,
            home,
            &ro_dir.to_string_lossy(),
        )
        .unwrap_err();

        // Restore write permissions so TempDir cleanup succeeds
        let mut restore = fs::metadata(&ro_dir).unwrap().permissions();
        restore.set_mode(0o755);
        fs::set_permissions(&ro_dir, restore).unwrap();

        assert_eq!(err.code, ErrorCode::DIR_NOT_WRITABLE);
        let reloaded = read_config_file(&cfg_path).unwrap().unwrap();
        assert_eq!(reloaded.storage_dir, saved.storage_dir);
    }

    #[test]
    fn confirming_default_dir_creates_it_and_preserves_unknown_fields() {
        let tmp = TempDir::new().unwrap();
        let home = tmp.path();
        let cfg_path = default_config_path(home);

        // Pre-seed config with unknown fields and an out-of-range split_ratio
        fs::create_dir_all(cfg_path.parent().unwrap()).unwrap();
        fs::write(
            &cfg_path,
            r#"{
                "version": 1,
                "storage_dir": "/nonexistent/old/path",
                "split_ratio": 0.9,
                "theme": "midnight-graphite",
                "custom_flag": true
            }"#,
        )
        .unwrap();

        let saved =
            validate_and_save_storage_dir_at(&cfg_path, home, "~/Documents/MarkdownCat")
                .unwrap();

        assert!(default_storage_dir(home).exists());
        assert_eq!(saved.split_ratio, 0.75);
        assert_eq!(
            saved.extra.get("theme"),
            Some(&serde_json::Value::String("midnight-graphite".to_string()))
        );
        assert_eq!(
            saved.extra.get("custom_flag"),
            Some(&serde_json::Value::Bool(true))
        );

        let raw = fs::read_to_string(&cfg_path).unwrap();
        assert!(raw.contains("\"theme\": \"midnight-graphite\""));
        assert!(raw.contains("\"custom_flag\": true"));
    }

    #[test]
    fn non_default_missing_dir_is_not_created_silently() {
        let tmp = TempDir::new().unwrap();
        let home = tmp.path();
        let cfg_path = default_config_path(home);
        let custom_missing = home.join("CustomMissing");

        let err = validate_and_save_storage_dir_at(
            &cfg_path,
            home,
            &custom_missing.to_string_lossy(),
        )
        .unwrap_err();

        assert_eq!(err.code, ErrorCode::DIR_NOT_FOUND);
        assert!(!custom_missing.exists());
    }

    #[test]
    fn allocate_blank_filename_handles_collisions_in_memory_only() {
        let tmp = TempDir::new().unwrap();
        let dir = tmp.path();
        let fixed_time = Local.with_ymd_and_hms(2026, 12, 13, 15, 48, 0).unwrap();

        let first = allocate_blank_filename_in(dir, fixed_time).unwrap();
        assert_eq!(first.filename, "20261213-154800.md");
        // Verify no 0-byte file was written to disk
        assert!(!Path::new(&first.full_path).exists());

        // Simulate existing files on disk
        fs::write(dir.join("20261213-154800.md"), "existing").unwrap();
        let second = allocate_blank_filename_in(dir, fixed_time).unwrap();
        assert_eq!(second.filename, "20261213-154800-1.md");
        assert!(!Path::new(&second.full_path).exists());

        fs::write(dir.join("20261213-154800-1.md"), "existing 2").unwrap();
        let third = allocate_blank_filename_in(dir, fixed_time).unwrap();
        assert_eq!(third.filename, "20261213-154800-2.md");
    }

    #[test]
    fn update_split_ratio_clamps_handles_non_finite_and_preserves_extra() {
        let tmp = TempDir::new().unwrap();
        let home = tmp.path();
        let cfg_path = default_config_path(home);
        let dir = home.join("Notes");
        fs::create_dir_all(&dir).unwrap();

        let mut extra = BTreeMap::new();
        extra.insert(
            "theme".to_string(),
            serde_json::Value::String("obsidian-studio".to_string()),
        );
        write_config_atomic(
            &cfg_path,
            &StorageConfig {
                version: 1,
                storage_dir: dir.to_string_lossy().into_owned(),
                split_ratio: 0.5,
                extra,
            },
        )
        .unwrap();

        assert_eq!(update_split_ratio_at(&cfg_path, 0.1).unwrap(), 0.25);
        assert_eq!(update_split_ratio_at(&cfg_path, 0.95).unwrap(), 0.75);
        assert_eq!(update_split_ratio_at(&cfg_path, f64::NAN).unwrap(), 0.5);
        assert_eq!(
            update_split_ratio_at(&cfg_path, f64::INFINITY).unwrap(),
            0.5
        );
        assert_eq!(
            update_split_ratio_at(&cfg_path, f64::NEG_INFINITY).unwrap(),
            0.5
        );
        assert_eq!(update_split_ratio_at(&cfg_path, 0.62).unwrap(), 0.62);

        let reloaded = read_config_file(&cfg_path).unwrap().unwrap();
        assert_eq!(reloaded.split_ratio, 0.62);
        assert_eq!(
            reloaded.extra.get("theme"),
            Some(&serde_json::Value::String("obsidian-studio".to_string()))
        );
    }

    #[test]
    fn config_mutex_serializes_concurrent_updates() {
        let tmp = TempDir::new().unwrap();
        let home = tmp.path();
        let cfg_path = default_config_path(home);
        let dir1 = home.join("Notes1");
        let dir2 = home.join("Notes2");
        fs::create_dir_all(&dir1).unwrap();
        fs::create_dir_all(&dir2).unwrap();

        validate_and_save_storage_dir_at(&cfg_path, home, &dir1.to_string_lossy()).unwrap();

        std::thread::scope(|s| {
            for i in 0..8 {
                let cfg_p = cfg_path.clone();
                let h = home.to_path_buf();
                let d2 = dir2.clone();
                s.spawn(move || {
                    if i % 2 == 0 {
                        update_split_ratio_at(&cfg_p, 0.3 + (i as f64) * 0.05).unwrap();
                    } else {
                        validate_and_save_storage_dir_at(&cfg_p, &h, &d2.to_string_lossy())
                            .unwrap();
                    }
                });
            }
        });

        let final_cfg = read_config_file(&cfg_path).unwrap().unwrap();
        assert!((0.25..=0.75).contains(&final_cfg.split_ratio));
    }

    #[test]
    fn save_document_concurrent_first_write_resolves_collisions_without_overwriting_existing() {
        let tmp = TempDir::new().unwrap();
        let dir = fs::canonicalize(tmp.path()).unwrap();

        let existing_1 = dir.join("20261213-154800-1.md");
        fs::write(&existing_1, "keep existing -1").unwrap();

        let requested = dir.join("20261213-154800.md").to_string_lossy().into_owned();

        let results: Vec<SaveResult> = std::thread::scope(|s| {
            let handles: Vec<_> = (0..3)
                .map(|i| {
                    let d = dir.clone();
                    let req = requested.clone();
                    s.spawn(move || {
                        save_document_in(&d, &req, &format!("content {}", i), true).unwrap()
                    })
                })
                .collect();
            handles.into_iter().map(|h| h.join().unwrap()).collect()
        });

        let mut names: Vec<String> = results
            .iter()
            .map(|r| {
                Path::new(&r.full_path)
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .into_owned()
            })
            .collect();
        names.sort();

        assert_eq!(
            names,
            vec![
                "20261213-154800-2.md",
                "20261213-154800-3.md",
                "20261213-154800.md",
            ]
        );
        assert_eq!(fs::read_to_string(&existing_1).unwrap(), "keep existing -1");

        // No temp files left behind
        let leftover_tmp: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with(".markdown-cat-tmp-")
            })
            .collect();
        assert!(leftover_tmp.is_empty());
    }

    #[test]
    fn save_document_overwrite_and_empty_bound_clear_work_atomically() {
        let tmp = TempDir::new().unwrap();
        let dir = fs::canonicalize(tmp.path()).unwrap();
        let target = dir.join("20261213-160000.md");
        let target_str = target.to_string_lossy().into_owned();

        let first = save_document_in(&dir, &target_str, "# Hello", true).unwrap();
        assert_eq!(first.full_path, target_str);
        assert_eq!(fs::read_to_string(&target).unwrap(), "# Hello");

        save_document_in(&dir, &target_str, "# Updated", false).unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "# Updated");

        // Bound document cleared -> 0 bytes written
        save_document_in(&dir, &target_str, "", false).unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "");
    }

    #[cfg(unix)]
    #[test]
    fn save_document_read_only_dir_fails_without_zero_byte_orphan() {
        let tmp = TempDir::new().unwrap();
        let dir = fs::canonicalize(tmp.path()).unwrap();
        let target = dir.join("20261213-161000.md");

        let mut perms = fs::metadata(&dir).unwrap().permissions();
        perms.set_mode(0o555);
        fs::set_permissions(&dir, perms).unwrap();

        let err = save_document_in(&dir, &target.to_string_lossy(), "# Draft", true).unwrap_err();

        let mut restore = fs::metadata(&dir).unwrap().permissions();
        restore.set_mode(0o755);
        fs::set_permissions(&dir, restore).unwrap();

        assert_eq!(err.code, ErrorCode::DIR_NOT_WRITABLE);
        assert!(!target.exists());
    }

    #[test]
    fn save_document_rejects_traversal_and_invalid_extensions() {
        let tmp = TempDir::new().unwrap();
        let dir = fs::canonicalize(tmp.path()).unwrap();

        for bad in [
            "../evil.md",
            "relative.md",
            &dir.join("note.txt").to_string_lossy(),
            &dir.join(".hidden.md").to_string_lossy(),
            "/tmp/outside.md",
        ] {
            let err = save_document_in(&dir, bad, "evil", true).unwrap_err();
            assert_eq!(err.code, ErrorCode::INVALID_PATH, "expected INVALID_PATH for {}", bad);
        }

        let missing_dir = dir.join("missing");
        let missing_target = missing_dir.join("20261213-162000.md");
        let err = save_document_in(&missing_dir, &missing_target.to_string_lossy(), "hi", true)
            .unwrap_err();
        assert_eq!(err.code, ErrorCode::DIR_NOT_FOUND);
    }

    #[test]
    fn list_documents_sorts_by_mtime_desc_with_filename_tiebreak_and_filters_invalid_entries() {
        let tmp = TempDir::new().unwrap();
        let dir = fs::canonicalize(tmp.path().join("notes")).unwrap_or_else(|_| {
            fs::create_dir_all(tmp.path().join("notes")).unwrap();
            fs::canonicalize(tmp.path().join("notes")).unwrap()
        });
        let outside = tmp.path().join("outside.md");
        fs::write(&outside, "# outside").unwrap();

        // Hidden, non-md, subdirectory ending in .md, dangling symlink, escaping symlink
        fs::write(dir.join(".hidden.md"), "hidden").unwrap();
        fs::write(dir.join("readme.txt"), "txt").unwrap();
        fs::create_dir_all(dir.join("folder.md")).unwrap();

        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(dir.join("does-not-exist.md"), dir.join("dangling.md")).unwrap();
            std::os::unix::fs::symlink(&outside, dir.join("escape.md")).unwrap();
        }

        let older = dir.join("20261213-100000.md");
        let newer = dir.join("20261213-120000.md");
        fs::write(&older, "# older").unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        fs::write(&newer, "# newer").unwrap();

        let list = list_documents_in(&dir).unwrap();
        let names: Vec<&str> = list.iter().map(|d| d.filename.as_str()).collect();
        assert_eq!(names, vec!["20261213-120000.md", "20261213-100000.md"]);
        assert!(list[0].mtime_ms >= list[1].mtime_ms);
    }

    #[test]
    fn read_document_returns_utf8_content_and_rejects_bad_paths_or_encoding() {
        let tmp = TempDir::new().unwrap();
        let dir = fs::canonicalize(tmp.path()).unwrap();
        let doc = dir.join("20261213-170000.md");
        fs::write(&doc, "# 标题\n\n正文").unwrap();

        let loaded = read_document_in(&dir, &doc.to_string_lossy()).unwrap();
        assert_eq!(loaded.filename, "20261213-170000.md");
        assert_eq!(loaded.full_path, doc.to_string_lossy());
        assert_eq!(loaded.content, "# 标题\n\n正文");

        let missing = dir.join("missing.md");
        assert_eq!(
            read_document_in(&dir, &missing.to_string_lossy())
                .unwrap_err()
                .code,
            ErrorCode::FILE_NOT_FOUND
        );

        let non_utf8 = dir.join("bad-utf8.md");
        fs::write(&non_utf8, [0xff, 0xfe, 0xfd]).unwrap();
        assert_eq!(
            read_document_in(&dir, &non_utf8.to_string_lossy())
                .unwrap_err()
                .code,
            ErrorCode::FILE_READ_FAILED
        );

        #[cfg(unix)]
        {
            let dangling = dir.join("dangling.md");
            std::os::unix::fs::symlink(dir.join("absent.md"), &dangling).unwrap();
            assert_eq!(
                read_document_in(&dir, &dangling.to_string_lossy())
                    .unwrap_err()
                    .code,
                ErrorCode::INVALID_PATH
            );
        }

        for bad in [
            "../secret.md",
            &dir.join(".hidden.md").to_string_lossy(),
            "/tmp/outside.md",
        ] {
            assert_eq!(
                read_document_in(&dir, bad).unwrap_err().code,
                ErrorCode::INVALID_PATH
            );
        }
    }

    #[test]
    fn update_theme_at_persists_top_level_theme_and_preserves_fields() {
        let tmp = TempDir::new().unwrap();
        let home = tmp.path();
        let cfg_path = default_config_path(home);
        let notes_dir = home.join("Notes");
        fs::create_dir_all(&notes_dir).unwrap();

        let mut extra = BTreeMap::new();
        extra.insert(
            "future_key".to_string(),
            serde_json::Value::String("keep_me".to_string()),
        );
        let cfg = StorageConfig {
            version: 1,
            storage_dir: notes_dir.to_string_lossy().into_owned(),
            split_ratio: 0.65,
            extra,
        };
        write_config_atomic(&cfg_path, &cfg).unwrap();

        assert_eq!(update_theme_at(&cfg_path, "paper").unwrap(), "paper");
        let raw = fs::read_to_string(&cfg_path).unwrap();
        let val: serde_json::Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(val["theme"], "paper");
        assert_eq!(val["version"], 1);
        assert_eq!(val["split_ratio"], 0.65);
        assert_eq!(val["future_key"], "keep_me");

        assert_eq!(update_theme_at(&cfg_path, "Paper").unwrap(), "obsidian");
        assert_eq!(update_theme_at(&cfg_path, "graphite").unwrap(), "graphite");
        let reloaded = read_config_file(&cfg_path).unwrap().unwrap();
        assert_eq!(
            reloaded.extra.get("theme").and_then(|v| v.as_str()),
            Some("graphite")
        );
        assert_eq!(
            reloaded.extra.get("future_key").and_then(|v| v.as_str()),
            Some("keep_me")
        );
    }

    #[test]
    fn update_theme_at_does_not_overwrite_corrupted_or_missing_config() {
        let tmp = TempDir::new().unwrap();
        let cfg_path = default_config_path(tmp.path());
        fs::create_dir_all(cfg_path.parent().unwrap()).unwrap();
        fs::write(&cfg_path, "{ invalid json").unwrap();

        let err = update_theme_at(&cfg_path, "paper").unwrap_err();
        assert_eq!(err.code, ErrorCode::CONFIG_READ_FAILED);
        assert_eq!(fs::read_to_string(&cfg_path).unwrap(), "{ invalid json");
    }

    #[test]
    fn update_locale_at_persists_valid_locale_and_preserves_other_fields() {
        let tmp = TempDir::new().unwrap();
        let cfg_path = default_config_path(tmp.path());
        let notes_dir = tmp.path().join("notes");
        fs::create_dir_all(&notes_dir).unwrap();

        let mut extra = BTreeMap::new();
        extra.insert(
            "theme".to_string(),
            serde_json::Value::String("obsidian".to_string()),
        );
        let cfg = StorageConfig {
            version: 1,
            storage_dir: notes_dir.to_string_lossy().into_owned(),
            split_ratio: 0.5,
            extra,
        };
        write_config_atomic(&cfg_path, &cfg).unwrap();

        assert_eq!(update_locale_at(&cfg_path, "en-US").unwrap(), "en-US");
        let raw = fs::read_to_string(&cfg_path).unwrap();
        let val: serde_json::Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(val["locale"], "en-US");
        assert_eq!(val["theme"], "obsidian");
        assert_eq!(val["split_ratio"], 0.5);

        assert_eq!(update_locale_at(&cfg_path, "fr-FR").unwrap(), "zh-CN");
        let reloaded = read_config_file(&cfg_path).unwrap().unwrap();
        assert_eq!(
            reloaded.extra.get("locale").and_then(|v| v.as_str()),
            Some("zh-CN")
        );
    }

    #[test]
    fn update_locale_at_does_not_overwrite_corrupted_or_missing_config() {
        let tmp = TempDir::new().unwrap();
        let cfg_path = default_config_path(tmp.path());
        fs::create_dir_all(cfg_path.parent().unwrap()).unwrap();
        fs::write(&cfg_path, "{ invalid json").unwrap();

        let err = update_locale_at(&cfg_path, "en-US").unwrap_err();
        assert_eq!(err.code, ErrorCode::CONFIG_READ_FAILED);
        assert_eq!(fs::read_to_string(&cfg_path).unwrap(), "{ invalid json");
    }

    #[test]
    fn normalize_windows_verbatim_strips_drive_and_unc_prefixes_only() {
        assert_eq!(
            normalize_windows_verbatim_str(r"\\?\C:\Users\Alice\Documents\MarkdownCat"),
            r"C:\Users\Alice\Documents\MarkdownCat"
        );
        assert_eq!(
            normalize_windows_verbatim_str(r"\\?\D:\Notes"),
            r"D:\Notes"
        );
        assert_eq!(
            normalize_windows_verbatim_str(r"\\?\UNC\fileserver\share\MarkdownCat"),
            r"\\fileserver\share\MarkdownCat"
        );
        assert_eq!(
            normalize_windows_verbatim_str(r"\\?\Volume{1234-5678}\MarkdownCat"),
            r"\\?\Volume{1234-5678}\MarkdownCat"
        );
        assert_eq!(
            normalize_windows_verbatim_str("/Users/alice/Documents/MarkdownCat"),
            "/Users/alice/Documents/MarkdownCat"
        );
    }

    #[cfg(windows)]
    #[test]
    fn windows_userprofile_default_dir_has_no_verbatim_prefix() {
        let home = Path::new(r"C:\Users\Alice");
        let default_dir = default_storage_dir(home);
        assert_eq!(
            normalize_windows_verbatim_str(&default_dir.to_string_lossy()),
            r"C:\Users\Alice\Documents\MarkdownCat"
        );
    }

    #[test]
    fn canonicalize_display_path_omits_windows_verbatim_prefix() {
        let tmp = TempDir::new().unwrap();
        let display = canonicalize_display_path(tmp.path()).unwrap();
        assert!(!display.starts_with(r"\\?\"));
    }
}
