use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Local};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, ErrorCode};

pub const MIN_SPLIT_RATIO: f64 = 0.25;
pub const MAX_SPLIT_RATIO: f64 = 0.75;
pub const DEFAULT_SPLIT_RATIO: f64 = 0.5;
pub const CONFIG_VERSION: u32 = 1;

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
        if ratio.is_nan() {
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
    let default_dir = default_storage_dir(home_dir).to_string_lossy().into_owned();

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

    let canonical = fs::canonicalize(&target).map_err(|err| {
        AppError::new(
            ErrorCode::DIR_NOT_FOUND,
            format!("无法解析存储文件夹路径 ({}): {}", target.display(), err),
        )
    })?;
    let canonical_str = canonical.to_string_lossy().into_owned();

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

pub fn allocate_blank_filename_in(
    storage_dir: &Path,
    now: DateTime<Local>,
) -> Result<DocumentTarget, AppError> {
    if !storage_dir.exists() || !storage_dir.is_dir() {
        return Err(AppError::new(
            ErrorCode::DIR_NOT_FOUND,
            format!("存储文件夹不存在: {}", storage_dir.display()),
        ));
    }

    let canonical_dir = fs::canonicalize(storage_dir).map_err(|err| {
        AppError::new(
            ErrorCode::DIR_NOT_FOUND,
            format!("无法解析存储文件夹路径: {}", err),
        )
    })?;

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

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;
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
}
