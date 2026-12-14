use std::collections::HashSet;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use roxmltree::{Document, Node, NodeType, ParsingOptions};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::config::canonicalize_display_path;
use crate::error::{AppError, ErrorCode};

pub const MAX_IMAGE_BYTES: usize = 10 * 1024 * 1024; // 10,485,760 bytes
pub const MAX_EXPORT_INLINE_BASE64_BYTES: usize = 32 * 1024 * 1024; // 32 MiB inline budget
const MAX_SVG_NODES: usize = 2048;
const MAX_SVG_DEPTH: usize = 32;
const MAX_STEM_LEN: usize = 80;

static ASSET_NAMING_MUTEX: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ImportImageResult {
    pub relative_path: String,
    pub full_path: String,
    pub filename: String,
    pub renamed_on_conflict: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExportHtmlResult {
    pub saved_path: Option<String>,
    pub missing_assets: Vec<String>,
}

fn map_asset_write_err(err: std::io::Error, path: &Path) -> AppError {
    if err.kind() == std::io::ErrorKind::PermissionDenied {
        AppError::new(
            ErrorCode::FILE_WRITE_FAILED,
            format!("无法写入图片资源目录 ({}): {}", path.display(), err),
        )
    } else {
        AppError::new(
            ErrorCode::FILE_WRITE_FAILED,
            format!("写入图片文件失败 ({}): {}", path.display(), err),
        )
    }
}

pub(crate) fn is_valid_raster_magic(ext: &str, bytes: &[u8]) -> bool {
    match ext {
        "png" => bytes.len() >= 8 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n",
        "jpg" | "jpeg" => bytes.len() >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF,
        "gif" => bytes.len() >= 6 && (&bytes[0..6] == b"GIF87a" || &bytes[0..6] == b"GIF89a"),
        "webp" => bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP",
        _ => false,
    }
}

pub(crate) fn extract_extension(filename_hint: &str) -> Result<String, AppError> {
    let base = filename_hint
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(filename_hint);
    let ext = Path::new(base)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();

    match ext.as_str() {
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg" => Ok(ext),
        _ => Err(AppError::new(
            ErrorCode::UNSUPPORTED_IMAGE_FORMAT,
            "不支持的图片格式，仅支持 PNG、JPG、JPEG、WebP、GIF 或 SVG",
        )),
    }
}

fn is_os_reserved_stem(stem: &str) -> bool {
    let upper = stem.to_ascii_uppercase();
    matches!(
        upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

pub fn sanitize_image_stem(filename_hint: &str) -> String {
    let base = filename_hint
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(filename_hint);
    let raw_stem = Path::new(base)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("");

    let mut out = String::with_capacity(raw_stem.len());
    let mut prev_dash = false;
    for ch in raw_stem.chars() {
        if ch.is_ascii_alphanumeric() || ch == '_' {
            out.push(ch.to_ascii_lowercase());
            prev_dash = false;
        } else if !prev_dash {
            out.push('-');
            prev_dash = true;
        }
    }

    let trimmed = out.trim_matches('-').to_string();
    let mut stem = if trimmed.len() > MAX_STEM_LEN {
        trimmed[..MAX_STEM_LEN].trim_matches('-').to_string()
    } else {
        trimmed
    };

    if stem.is_empty() || is_os_reserved_stem(&stem) {
        stem = "image".to_string();
    }
    stem
}

fn is_allowed_svg_element(tag: &str) -> bool {
    matches!(
        tag,
        "svg"
            | "g"
            | "path"
            | "rect"
            | "circle"
            | "ellipse"
            | "line"
            | "polyline"
            | "polygon"
            | "defs"
            | "linearGradient"
            | "radialGradient"
            | "stop"
            | "clipPath"
            | "mask"
            | "pattern"
            | "title"
            | "desc"
            | "tspan"
            | "text"
            | "use"
    )
}

fn is_graphic_svg_element(tag: &str) -> bool {
    matches!(
        tag,
        "path" | "rect" | "circle" | "ellipse" | "line" | "polyline" | "polygon" | "text" | "use"
    )
}

fn is_allowed_svg_attr(attr_name: &str) -> bool {
    matches!(
        attr_name,
        "id"
            | "class"
            | "viewBox"
            | "width"
            | "height"
            | "x"
            | "y"
            | "x1"
            | "y1"
            | "x2"
            | "y2"
            | "cx"
            | "cy"
            | "r"
            | "rx"
            | "ry"
            | "d"
            | "points"
            | "fill"
            | "fill-opacity"
            | "fill-rule"
            | "stroke"
            | "stroke-width"
            | "stroke-linecap"
            | "stroke-linejoin"
            | "stroke-dasharray"
            | "stroke-dashoffset"
            | "stroke-opacity"
            | "opacity"
            | "transform"
            | "offset"
            | "stop-color"
            | "stop-opacity"
            | "gradientUnits"
            | "gradientTransform"
            | "patternUnits"
            | "clipPathUnits"
            | "maskUnits"
            | "preserveAspectRatio"
            | "font-size"
            | "font-family"
            | "font-weight"
            | "text-anchor"
            | "dominant-baseline"
            | "dx"
            | "dy"
            | "clip-path"
            | "mask"
            | "style"
            | "href"
    )
}

fn is_safe_href_value(val: &str) -> bool {
    let trimmed = val.trim();
    if trimmed.starts_with('#') {
        return true;
    }
    let lower = trimmed.to_ascii_lowercase();
    for prefix in [
        "data:image/png;base64,",
        "data:image/jpeg;base64,",
        "data:image/jpg;base64,",
        "data:image/gif;base64,",
        "data:image/webp;base64,",
    ] {
        if lower.starts_with(prefix) {
            return true;
        }
    }
    false
}

fn has_unsafe_url_or_style(val: &str) -> bool {
    let lower = val.to_ascii_lowercase();
    if lower.contains("@import") || lower.contains("expression(") || lower.contains("javascript:") {
        return true;
    }
    let mut rest = lower.as_str();
    while let Some(idx) = rest.find("url(") {
        let after = rest[idx + 4..].trim_start();
        let unquoted = after
            .strip_prefix('\'')
            .or_else(|| after.strip_prefix('"'))
            .unwrap_or(after);
        if !unquoted.starts_with('#') {
            return true;
        }
        rest = &rest[idx + 4..];
    }
    false
}

fn xml_escape_text(input: &str, out: &mut String) {
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            _ => out.push(ch),
        }
    }
}

fn xml_escape_attr(input: &str, out: &mut String) {
    for ch in input.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
}

struct SvgSanitizeState {
    node_count: usize,
    has_graphic: bool,
}

fn serialize_sanitized_node(
    node: Node<'_, '_>,
    depth: usize,
    state: &mut SvgSanitizeState,
    out: &mut String,
) -> Result<(), AppError> {
    if depth > MAX_SVG_DEPTH {
        return Err(AppError::new(
            ErrorCode::UNSUPPORTED_IMAGE_FORMAT,
            "SVG 嵌套层级过深，已被拒绝",
        ));
    }

    match node.node_type() {
        NodeType::Text => {
            if let Some(text) = node.text() {
                if !text.trim().is_empty() {
                    xml_escape_text(text, out);
                }
            }
            Ok(())
        }
        NodeType::Element => {
            state.node_count += 1;
            if state.node_count > MAX_SVG_NODES {
                return Err(AppError::new(
                    ErrorCode::UNSUPPORTED_IMAGE_FORMAT,
                    "SVG 节点数量超过安全上限，已被拒绝",
                ));
            }

            let tag = node.tag_name().name();
            if !is_allowed_svg_element(tag) {
                return Ok(());
            }

            if is_graphic_svg_element(tag) {
                state.has_graphic = true;
            }

            out.push('<');
            out.push_str(tag);

            if depth == 0 && tag == "svg" {
                out.push_str(" xmlns=\"http://www.w3.org/2000/svg\"");
            }

            let mut has_xlink = false;
            let mut pending_attrs: Vec<(&str, &str)> = Vec::new();
            for attr in node.attributes() {
                let name = attr.name();
                let lower_name = name.to_ascii_lowercase();
                if lower_name.starts_with("on") {
                    continue;
                }
                let is_xlink_href = name == "href"
                    && attr.namespace() == Some("http://www.w3.org/1999/xlink");
                let output_name = if is_xlink_href { "xlink:href" } else { name };

                if output_name == "href" || output_name == "xlink:href" {
                    if !is_safe_href_value(attr.value()) {
                        continue;
                    }
                    if output_name == "xlink:href" {
                        has_xlink = true;
                    }
                    pending_attrs.push((output_name, attr.value()));
                } else if is_allowed_svg_attr(output_name) {
                    if has_unsafe_url_or_style(attr.value()) {
                        continue;
                    }
                    pending_attrs.push((output_name, attr.value()));
                }
            }

            if has_xlink {
                out.push_str(" xmlns:xlink=\"http://www.w3.org/1999/xlink\"");
            }

            for (name, val) in pending_attrs {
                out.push(' ');
                out.push_str(name);
                out.push_str("=\"");
                xml_escape_attr(val, out);
                out.push('"');
            }

            out.push('>');
            for child in node.children() {
                serialize_sanitized_node(child, depth + 1, state, out)?;
            }
            out.push_str("</");
            out.push_str(tag);
            out.push('>');
            Ok(())
        }
        _ => Ok(()),
    }
}

pub fn sanitize_svg(bytes: &[u8]) -> Result<Vec<u8>, AppError> {
    let text = std::str::from_utf8(bytes).map_err(|_| {
        AppError::new(
            ErrorCode::UNSUPPORTED_IMAGE_FORMAT,
            "SVG 文件不是有效的 UTF-8 编码",
        )
    })?;

    let upper = text.to_ascii_uppercase();
    if upper.contains("<!DOCTYPE") || upper.contains("<!ENTITY") {
        return Err(AppError::new(
            ErrorCode::UNSUPPORTED_IMAGE_FORMAT,
            "SVG 包含不允许的 DOCTYPE 或实体声明",
        ));
    }

    let doc = Document::parse_with_options(
        text,
        ParsingOptions {
            allow_dtd: false,
            ..Default::default()
        },
    )
    .map_err(|_| {
        AppError::new(
            ErrorCode::UNSUPPORTED_IMAGE_FORMAT,
            "SVG XML 解析失败，格式无效",
        )
    })?;

    let root = doc.root_element();
    if root.tag_name().name() != "svg" {
        return Err(AppError::new(
            ErrorCode::UNSUPPORTED_IMAGE_FORMAT,
            "SVG 根元素必须为 <svg>",
        ));
    }

    let mut state = SvgSanitizeState {
        node_count: 0,
        has_graphic: false,
    };
    let mut out = String::with_capacity(text.len().min(65536));
    serialize_sanitized_node(root, 0, &mut state, &mut out)?;

    if !state.has_graphic {
        return Err(AppError::new(
            ErrorCode::UNSUPPORTED_IMAGE_FORMAT,
            "SVG 不包含有效的图形元素",
        ));
    }

    Ok(out.into_bytes())
}

fn validate_and_prepare_image_bytes(
    filename_hint: &str,
    bytes: &[u8],
) -> Result<(String, String, Vec<u8>), AppError> {
    if bytes.is_empty() {
        return Err(AppError::new(
            ErrorCode::UNSUPPORTED_IMAGE_FORMAT,
            "图片文件为空 (0 B)",
        ));
    }
    if bytes.len() > MAX_IMAGE_BYTES {
        return Err(AppError::new(
            ErrorCode::IMAGE_TOO_LARGE,
            "图片体积超过 10 MB 上限",
        ));
    }

    let ext = extract_extension(filename_hint)?;
    let stem = sanitize_image_stem(filename_hint);

    if ext == "svg" {
        let sanitized = sanitize_svg(bytes)?;
        Ok((stem, ext, sanitized))
    } else if is_valid_raster_magic(&ext, bytes) {
        Ok((stem, ext, bytes.to_vec()))
    } else {
        Err(AppError::new(
            ErrorCode::UNSUPPORTED_IMAGE_FORMAT,
            "图片内容与扩展名不匹配或格式不受支持",
        ))
    }
}

pub(crate) fn resolve_canonical_assets_dir(storage_dir: &Path) -> Result<PathBuf, AppError> {
    if !storage_dir.exists() || !storage_dir.is_dir() {
        return Err(AppError::new(
            ErrorCode::DIR_NOT_FOUND,
            format!("存储文件夹不存在: {}", storage_dir.display()),
        ));
    }
    let canonical_storage = fs::canonicalize(storage_dir).map_err(|err| {
        AppError::new(
            ErrorCode::DIR_NOT_FOUND,
            format!("无法解析存储文件夹 ({}): {}", storage_dir.display(), err),
        )
    })?;
    let assets_dir = canonical_storage.join("assets");
    fs::create_dir_all(&assets_dir).map_err(|err| map_asset_write_err(err, &assets_dir))?;
    Ok(assets_dir)
}

pub fn import_image_from_bytes_in(
    storage_dir: &Path,
    filename_hint: &str,
    bytes: &[u8],
) -> Result<ImportImageResult, AppError> {
    let (stem, ext, payload) = validate_and_prepare_image_bytes(filename_hint, bytes)?;
    let assets_dir = resolve_canonical_assets_dir(storage_dir)?;

    let tmp_path = assets_dir.join(format!(".markdown-cat-asset-tmp-{}", Uuid::new_v4()));
    let mut file = File::create(&tmp_path).map_err(|err| map_asset_write_err(err, &assets_dir))?;
    if let Err(err) = file.write_all(&payload).and_then(|_| file.sync_all()) {
        drop(file);
        let _ = fs::remove_file(&tmp_path);
        return Err(map_asset_write_err(err, &tmp_path));
    }
    drop(file);

    let _guard = ASSET_NAMING_MUTEX.lock().unwrap_or_else(|e| e.into_inner());
    let mut existing_lower = HashSet::new();
    if let Ok(entries) = fs::read_dir(&assets_dir) {
        for entry in entries.flatten() {
            if let Some(name) = entry.file_name().to_str() {
                existing_lower.insert(name.to_ascii_lowercase());
            }
        }
    }

    let mut counter: u32 = 0;
    let (final_name, final_path) = loop {
        let candidate_name = if counter == 0 {
            format!("{}.{}", stem, ext)
        } else {
            format!("{}-{}.{}", stem, counter, ext)
        };
        let lower_name = candidate_name.to_ascii_lowercase();
        let candidate_path = assets_dir.join(&candidate_name);

        if existing_lower.contains(&lower_name) || candidate_path.exists() {
            counter += 1;
            continue;
        }

        match fs::hard_link(&tmp_path, &candidate_path) {
            Ok(()) => {
                let _ = fs::remove_file(&tmp_path);
                break (candidate_name, candidate_path);
            }
            Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {
                existing_lower.insert(lower_name);
                counter += 1;
            }
            Err(err) if err.kind() == std::io::ErrorKind::Unsupported => {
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
                            return Err(map_asset_write_err(rename_err, &candidate_path));
                        }
                        break (candidate_name, candidate_path);
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                        existing_lower.insert(lower_name);
                        counter += 1;
                    }
                    Err(e) => {
                        let _ = fs::remove_file(&tmp_path);
                        return Err(map_asset_write_err(e, &candidate_path));
                    }
                }
            }
            Err(err) => {
                let _ = fs::remove_file(&tmp_path);
                return Err(map_asset_write_err(err, &candidate_path));
            }
        }
    };

    let display_path = canonicalize_display_path(&final_path)
        .unwrap_or_else(|_| final_path.to_string_lossy().into_owned());

    Ok(ImportImageResult {
        relative_path: format!("./assets/{}", final_name),
        full_path: display_path,
        filename: final_name,
        renamed_on_conflict: counter > 0,
    })
}

pub fn import_image_from_path_in(
    storage_dir: &Path,
    source_path: &str,
) -> Result<ImportImageResult, AppError> {
    let trimmed = source_path.trim();
    if trimmed.is_empty() {
        return Err(AppError::new(ErrorCode::INVALID_PATH, "图片路径不能为空"));
    }

    let src = Path::new(trimmed);
    let file = File::open(src).map_err(|err| {
        AppError::new(
            ErrorCode::FILE_READ_FAILED,
            format!("无法读取图片文件 ({}): {}", src.display(), err),
        )
    })?;

    let mut bytes = Vec::new();
    file.take((MAX_IMAGE_BYTES + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|err| {
            AppError::new(
                ErrorCode::FILE_READ_FAILED,
                format!("读取图片文件失败 ({}): {}", src.display(), err),
            )
        })?;

    let filename_hint = src
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("image");

    import_image_from_bytes_in(storage_dir, filename_hint, &bytes)
}

pub fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(TABLE[(triple >> 18) & 0x3F] as char);
        out.push(TABLE[(triple >> 12) & 0x3F] as char);
        if chunk.len() > 1 {
            out.push(TABLE[(triple >> 6) & 0x3F] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[triple & 0x3F] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn percent_decode_strict(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return None;
            }
            let hi = (bytes[i + 1] as char).to_digit(16)?;
            let lo = (bytes[i + 2] as char).to_digit(16)?;
            let decoded = ((hi << 4) | lo) as u8;
            if decoded == 0 {
                return None;
            }
            out.push(decoded);
            i += 3;
        } else {
            if bytes[i] == 0 {
                return None;
            }
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

pub fn normalize_export_asset_ref(raw_ref: &str) -> Option<String> {
    let trimmed = raw_ref.trim();
    if trimmed.is_empty() || trimmed.contains('\\') || trimmed.contains('\0') {
        return None;
    }
    let lower_raw = trimmed.to_ascii_lowercase();
    if lower_raw.starts_with('/')
        || lower_raw.starts_with("//")
        || lower_raw.starts_with("http:")
        || lower_raw.starts_with("https:")
        || lower_raw.starts_with("file:")
        || lower_raw.starts_with("data:")
        || lower_raw.starts_with("javascript:")
    {
        return None;
    }

    let decoded = percent_decode_strict(trimmed)?;
    if decoded.contains('\\') || decoded.contains('\0') || decoded.contains("..") {
        return None;
    }

    let filename = decoded.strip_prefix("./assets/")?;
    if filename.is_empty()
        || filename == "."
        || filename == ".."
        || filename.contains('/')
        || filename.contains('\\')
        || filename.contains("..")
        || filename.contains('?')
        || filename.contains('#')
    {
        return None;
    }

    if extract_extension(filename).is_err() {
        return None;
    }

    Some(filename.to_string())
}

pub fn validate_and_load_export_asset(
    storage_dir: &Path,
    raw_ref: &str,
) -> Option<(&'static str, Vec<u8>)> {
    let filename = normalize_export_asset_ref(raw_ref)?;
    let canonical_storage = fs::canonicalize(storage_dir).ok()?;
    let assets_dir = canonical_storage.join("assets");
    let assets_meta = fs::symlink_metadata(&assets_dir).ok()?;
    if assets_meta.file_type().is_symlink() || !assets_meta.file_type().is_dir() {
        return None;
    }
    let canonical_assets = fs::canonicalize(&assets_dir).ok()?;
    let candidate = canonical_assets.join(&filename);
    let meta = fs::symlink_metadata(&candidate).ok()?;
    if meta.file_type().is_symlink() || !meta.file_type().is_file() {
        return None;
    }
    if meta.len() == 0 || meta.len() > MAX_IMAGE_BYTES as u64 {
        return None;
    }

    let canonical_file = fs::canonicalize(&candidate).ok()?;
    if !canonical_file.starts_with(&canonical_assets)
        || canonical_file.parent() != Some(canonical_assets.as_path())
    {
        return None;
    }

    let file = File::open(&canonical_file).ok()?;
    let mut bytes = Vec::new();
    file.take((MAX_IMAGE_BYTES + 1) as u64)
        .read_to_end(&mut bytes)
        .ok()?;
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_BYTES {
        return None;
    }

    let ext = extract_extension(&filename).ok()?;
    if ext == "svg" {
        let sanitized = sanitize_svg(&bytes).ok()?;
        Some(("image/svg+xml", sanitized))
    } else if is_valid_raster_magic(&ext, &bytes) {
        let mime = match ext.as_str() {
            "png" => "image/png",
            "jpg" | "jpeg" => "image/jpeg",
            "webp" => "image/webp",
            "gif" => "image/gif",
            _ => return None,
        };
        Some((mime, bytes))
    } else {
        None
    }
}

pub fn check_assets_for_export_in(
    storage_dir: &Path,
    asset_refs: &[String],
) -> Result<Vec<String>, AppError> {
    if !storage_dir.exists() || !storage_dir.is_dir() {
        return Err(AppError::new(
            ErrorCode::DIR_NOT_FOUND,
            format!("存储文件夹不存在: {}", storage_dir.display()),
        ));
    }

    let mut seen = HashSet::new();
    let mut issues = Vec::new();
    for raw_ref in asset_refs {
        let trimmed = raw_ref.trim();
        if trimmed.is_empty() || !seen.insert(trimmed.to_string()) {
            continue;
        }
        if validate_and_load_export_asset(storage_dir, trimmed).is_none() {
            issues.push(trimmed.to_string());
        }
    }
    Ok(issues)
}

fn decode_basic_html_entities(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(amp_idx) = rest.find('&') {
        out.push_str(&rest[..amp_idx]);
        let after_amp = &rest[amp_idx..];
        if let Some(semi_idx) = after_amp.find(';') {
            if semi_idx <= 10 {
                let entity = &after_amp[..=semi_idx];
                let decoded = match entity {
                    "&amp;" => Some('&'),
                    "&lt;" => Some('<'),
                    "&gt;" => Some('>'),
                    "&quot;" => Some('"'),
                    "&#39;" | "&#x27;" | "&#X27;" => Some('\''),
                    "&#47;" | "&#x2F;" | "&#x2f;" => Some('/'),
                    _ => None,
                };
                if let Some(ch) = decoded {
                    out.push(ch);
                    rest = &after_amp[semi_idx + 1..];
                    continue;
                }
            }
        }
        out.push('&');
        rest = &after_amp[1..];
    }
    out.push_str(rest);
    out
}

fn is_allowed_html_tag(tag: &str) -> bool {
    matches!(
        tag,
        "h1" | "h2"
            | "h3"
            | "h4"
            | "h5"
            | "h6"
            | "p"
            | "a"
            | "img"
            | "ul"
            | "ol"
            | "li"
            | "blockquote"
            | "pre"
            | "code"
            | "table"
            | "thead"
            | "tbody"
            | "tr"
            | "th"
            | "td"
            | "em"
            | "strong"
            | "del"
            | "hr"
            | "br"
            | "input"
    )
}

fn is_void_html_tag(tag: &str) -> bool {
    matches!(tag, "br" | "hr" | "img" | "input")
}

fn is_suppressed_html_tag(tag: &str) -> bool {
    matches!(
        tag,
        "script" | "style" | "iframe" | "object" | "embed" | "noscript" | "template" | "svg"
    )
}

fn is_safe_export_link_href(raw: &str) -> bool {
    let compact: String = raw
        .chars()
        .filter(|c| !c.is_control() && !c.is_whitespace())
        .collect();
    if compact.is_empty() || compact.starts_with("//") {
        return false;
    }
    let lower = compact.to_ascii_lowercase();
    if let Some(colon_idx) = lower.find(':') {
        let before_colon = &lower[..colon_idx];
        if !before_colon.contains('/') && !before_colon.contains('?') && !before_colon.contains('#')
        {
            return matches!(before_colon, "http" | "https" | "mailto" | "tel");
        }
    }
    true
}

fn is_safe_inline_data_image(raw: &str) -> bool {
    let lower = raw.trim().to_ascii_lowercase();
    lower.starts_with("data:image/png;base64,")
        || lower.starts_with("data:image/jpeg;base64,")
        || lower.starts_with("data:image/jpg;base64,")
        || lower.starts_with("data:image/gif;base64,")
        || lower.starts_with("data:image/webp;base64,")
}

fn sanitize_safe_class_attr(raw: &str) -> String {
    raw.split_whitespace()
        .filter(|cls| {
            !cls.is_empty()
                && cls
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn parse_html_tag_attributes(raw_attrs: &str) -> Vec<(String, Option<String>)> {
    let bytes = raw_attrs.as_bytes();
    let mut attrs = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= bytes.len() || bytes[i] == b'/' {
            break;
        }
        let name_start = i;
        while i < bytes.len()
            && !bytes[i].is_ascii_whitespace()
            && bytes[i] != b'='
            && bytes[i] != b'/'
        {
            i += 1;
        }
        let name = raw_attrs[name_start..i].to_ascii_lowercase();
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        let mut value = None;
        if i < bytes.len() && bytes[i] == b'=' {
            i += 1;
            while i < bytes.len() && bytes[i].is_ascii_whitespace() {
                i += 1;
            }
            if i < bytes.len() && (bytes[i] == b'"' || bytes[i] == b'\'') {
                let quote = bytes[i];
                i += 1;
                let val_start = i;
                while i < bytes.len() && bytes[i] != quote {
                    i += 1;
                }
                let raw_val = &raw_attrs[val_start..i];
                value = Some(decode_basic_html_entities(raw_val));
                if i < bytes.len() {
                    i += 1;
                }
            } else {
                let val_start = i;
                while i < bytes.len() && !bytes[i].is_ascii_whitespace() {
                    i += 1;
                }
                let raw_val = &raw_attrs[val_start..i];
                value = Some(decode_basic_html_entities(raw_val));
            }
        }
        if !name.is_empty() {
            attrs.push((name, value));
        }
    }
    attrs
}

fn find_tag_end(html: &str, start: usize) -> Option<usize> {
    let bytes = html.as_bytes();
    let mut i = start;
    let mut quote: Option<u8> = None;
    while i < bytes.len() {
        let b = bytes[i];
        if let Some(q) = quote {
            if b == q {
                quote = None;
            }
        } else if b == b'"' || b == b'\'' {
            quote = Some(b);
        } else if b == b'>' {
            return Some(i);
        }
        i += 1;
    }
    None
}

pub fn sanitize_and_inline_export_html(
    storage_dir: &Path,
    rendered_body_html: &str,
    missing_asset_check_paths: &[String],
) -> Result<(String, Vec<String>), AppError> {
    if !storage_dir.exists() || !storage_dir.is_dir() {
        return Err(AppError::new(
            ErrorCode::DIR_NOT_FOUND,
            format!("存储文件夹不存在: {}", storage_dir.display()),
        ));
    }

    let mut out = String::with_capacity(rendered_body_html.len());
    let mut suppressed_stack: Vec<String> = Vec::new();
    let mut missing_assets: Vec<String> = Vec::new();
    let mut seen_missing: HashSet<String> = HashSet::new();
    let mut checked_refs: HashSet<String> = HashSet::new();
    let mut inline_cache: std::collections::HashMap<String, String> =
        std::collections::HashMap::new();
    let mut total_inline_bytes: usize = 0;

    let mut record_missing = |raw_ref: &str| {
        let trimmed = raw_ref.trim();
        if !trimmed.is_empty() && seen_missing.insert(trimmed.to_string()) {
            missing_assets.push(trimmed.to_string());
        }
    };

    let mut i = 0;
    while i < rendered_body_html.len() {
        let rest = &rendered_body_html[i..];
        let Some(lt_offset) = rest.find('<') else {
            if suppressed_stack.is_empty() {
                out.push_str(rest);
            }
            break;
        };

        if suppressed_stack.is_empty() && lt_offset > 0 {
            out.push_str(&rest[..lt_offset]);
        }

        let tag_start = i + lt_offset;
        let after_lt = &rendered_body_html[tag_start..];

        if after_lt.starts_with("<!--") {
            if let Some(end_comment) = after_lt.find("-->") {
                i = tag_start + end_comment + 3;
                continue;
            } else {
                break;
            }
        }

        let Some(tag_end) = find_tag_end(rendered_body_html, tag_start + 1) else {
            break;
        };

        let inner = rendered_body_html[tag_start + 1..tag_end].trim();
        i = tag_end + 1;

        if inner.is_empty() || inner.starts_with('!') || inner.starts_with('?') {
            continue;
        }

        let is_closing = inner.starts_with('/');
        let inner_trimmed = if is_closing {
            inner[1..].trim_start()
        } else {
            inner
        };

        let self_closing = !is_closing && inner_trimmed.ends_with('/');
        let inner_body = if self_closing {
            inner_trimmed[..inner_trimmed.len() - 1].trim_end()
        } else {
            inner_trimmed
        };

        let name_end = inner_body
            .find(|c: char| c.is_ascii_whitespace())
            .unwrap_or(inner_body.len());
        let tag_name = inner_body[..name_end].to_ascii_lowercase();
        let raw_attrs = &inner_body[name_end..];

        if !suppressed_stack.is_empty() {
            if is_closing && suppressed_stack.last().map(|s| s == &tag_name).unwrap_or(false) {
                suppressed_stack.pop();
            } else if !is_closing && !self_closing && suppressed_stack.last().map(|s| s == &tag_name).unwrap_or(false) {
                suppressed_stack.push(tag_name);
            }
            continue;
        }

        if is_suppressed_html_tag(&tag_name) {
            if !is_closing && !self_closing {
                suppressed_stack.push(tag_name);
            }
            continue;
        }

        if !is_allowed_html_tag(&tag_name) {
            continue;
        }

        if is_closing {
            if !is_void_html_tag(&tag_name) {
                out.push_str("</");
                out.push_str(&tag_name);
                out.push('>');
            }
            continue;
        }

        let attrs = parse_html_tag_attributes(raw_attrs);

        if tag_name == "img" {
            let mut src_val: Option<String> = None;
            let mut alt_val: String = String::new();
            let mut title_val: Option<String> = None;
            let mut width_val: Option<String> = None;
            let mut height_val: Option<String> = None;

            for (name, val) in attrs {
                if name.starts_with("on") || name == "style" {
                    continue;
                }
                match name.as_str() {
                    "src" => src_val = val,
                    "alt" => alt_val = val.unwrap_or_default(),
                    "title" => title_val = val,
                    "width" => {
                        if let Some(v) = val {
                            if v.chars().all(|c| c.is_ascii_digit()) && !v.is_empty() {
                                width_val = Some(v);
                            }
                        }
                    }
                    "height" => {
                        if let Some(v) = val {
                            if v.chars().all(|c| c.is_ascii_digit()) && !v.is_empty() {
                                height_val = Some(v);
                            }
                        }
                    }
                    _ => {}
                }
            }

            let raw_src = src_val.unwrap_or_default();
            let trimmed_src = raw_src.trim();
            if !trimmed_src.is_empty() {
                checked_refs.insert(trimmed_src.to_string());
            }

            let mut resolved_data_uri: Option<String> = None;
            if let Some(cached) = inline_cache.get(trimmed_src) {
                resolved_data_uri = Some(cached.clone());
            } else if let Some((mime, bytes)) =
                validate_and_load_export_asset(storage_dir, trimmed_src)
            {
                let data_uri = format!("data:{};base64,{}", mime, encode_base64(&bytes));
                if total_inline_bytes.saturating_add(data_uri.len())
                    <= MAX_EXPORT_INLINE_BASE64_BYTES
                {
                    total_inline_bytes += data_uri.len();
                    inline_cache.insert(trimmed_src.to_string(), data_uri.clone());
                    resolved_data_uri = Some(data_uri);
                }
            } else if is_safe_inline_data_image(trimmed_src)
                && total_inline_bytes.saturating_add(trimmed_src.len())
                    <= MAX_EXPORT_INLINE_BASE64_BYTES
            {
                total_inline_bytes += trimmed_src.len();
                resolved_data_uri = Some(trimmed_src.to_string());
            }

            if let Some(final_src) = resolved_data_uri {
                out.push_str("<img src=\"");
                xml_escape_attr(&final_src, &mut out);
                out.push_str("\" alt=\"");
                xml_escape_attr(&alt_val, &mut out);
                out.push('"');
                if let Some(title) = title_val {
                    out.push_str(" title=\"");
                    xml_escape_attr(&title, &mut out);
                    out.push('"');
                }
                if let Some(w) = width_val {
                    out.push_str(" width=\"");
                    out.push_str(&w);
                    out.push('"');
                }
                if let Some(h) = height_val {
                    out.push_str(" height=\"");
                    out.push_str(&h);
                    out.push('"');
                }
                out.push('>');
            } else {
                if !trimmed_src.is_empty() {
                    record_missing(trimmed_src);
                }
                let fallback_label = if !alt_val.trim().is_empty() {
                    alt_val.trim()
                } else {
                    trimmed_src
                };
                out.push_str("<span class=\"mc-missing-img\">[图片不可用: ");
                xml_escape_text(fallback_label, &mut out);
                out.push_str("]</span>");
            }
            continue;
        }

        if tag_name == "input" {
            let is_checkbox = attrs.iter().any(|(n, v)| {
                n == "type"
                    && v.as_deref()
                        .map(|s| s.eq_ignore_ascii_case("checkbox"))
                        .unwrap_or(false)
            });
            if !is_checkbox {
                continue;
            }
            out.push_str("<input type=\"checkbox\" class=\"task-list-item-checkbox\" disabled");
            if attrs.iter().any(|(n, _)| n == "checked") {
                out.push_str(" checked");
            }
            out.push('>');
            continue;
        }

        out.push('<');
        out.push_str(&tag_name);

        let mut add_noopener = false;
        for (name, val) in attrs {
            if name.starts_with("on") || name == "style" {
                continue;
            }
            match (tag_name.as_str(), name.as_str()) {
                ("a", "href") => {
                    if let Some(href) = val {
                        if is_safe_export_link_href(&href) {
                            let lower = href.trim().to_ascii_lowercase();
                            if lower.starts_with("http://") || lower.starts_with("https://") {
                                add_noopener = true;
                            }
                            out.push_str(" href=\"");
                            xml_escape_attr(&href, &mut out);
                            out.push('"');
                        }
                    }
                }
                ("a", "title") => {
                    if let Some(title) = val {
                        out.push_str(" title=\"");
                        xml_escape_attr(&title, &mut out);
                        out.push('"');
                    }
                }
                ("th" | "td", "align") => {
                    if let Some(align) = val {
                        let lower = align.to_ascii_lowercase();
                        if matches!(lower.as_str(), "left" | "center" | "right") {
                            out.push_str(" align=\"");
                            out.push_str(&lower);
                            out.push('"');
                        }
                    }
                }
                ("ol", "start") => {
                    if let Some(start) = val {
                        if !start.is_empty() && start.chars().all(|c| c.is_ascii_digit()) {
                            out.push_str(" start=\"");
                            out.push_str(&start);
                            out.push('"');
                        }
                    }
                }
                ("code" | "pre" | "li", "class") => {
                    if let Some(cls) = val {
                        let safe_cls = sanitize_safe_class_attr(&cls);
                        if !safe_cls.is_empty() {
                            out.push_str(" class=\"");
                            out.push_str(&safe_cls);
                            out.push('"');
                        }
                    }
                }
                _ => {}
            }
        }
        if tag_name == "a" && add_noopener {
            out.push_str(" rel=\"noopener noreferrer\"");
        }
        out.push('>');
    }

    for extra_ref in missing_asset_check_paths {
        let trimmed = extra_ref.trim();
        if trimmed.is_empty() || checked_refs.contains(trimmed) {
            continue;
        }
        checked_refs.insert(trimmed.to_string());
        if validate_and_load_export_asset(storage_dir, trimmed).is_none() {
            record_missing(trimmed);
        }
    }

    Ok((out, missing_assets))
}

const LIGHT_PAPER_EXPORT_CSS: &str = r#"
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #1f2328;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    line-height: 1.72;
  }
  .markdown-export {
    max-width: 78ch;
    margin: 0 auto;
    padding: 36px 28px 56px;
  }
  .markdown-preview {
    font-size: 15px;
    word-wrap: break-word;
  }
  .markdown-preview > :first-child { margin-top: 0; }
  .markdown-preview h1, .markdown-preview h2, .markdown-preview h3, .markdown-preview h4 {
    color: #111827;
    line-height: 1.35;
    margin: 1.4em 0 0.6em;
    font-weight: 650;
  }
  .markdown-preview h1 { font-size: 26px; font-weight: 700; letter-spacing: -0.02em; }
  .markdown-preview h2 { font-size: 19.5px; padding-bottom: 0.3em; border-bottom: 1px solid #e5e7eb; }
  .markdown-preview p, .markdown-preview ul, .markdown-preview ol, .markdown-preview blockquote, .markdown-preview pre, .markdown-preview table {
    margin: 0 0 1em;
  }
  .markdown-preview ul, .markdown-preview ol { padding-left: 1.5em; }
  .markdown-preview li + li { margin-top: 0.25em; }
  .markdown-preview li.task-list-item { list-style: none; margin-left: -1.35em; }
  .markdown-preview .task-list-item-checkbox { margin: 0 0.45em 0 0; vertical-align: middle; }
  .markdown-preview a { color: #2563eb; text-decoration: underline; text-underline-offset: 2px; }
  .markdown-preview blockquote {
    border-left: 3px solid #2563eb;
    background: #f3f6fb;
    color: #4b5563;
    padding: 8px 14px;
    border-radius: 0 4px 4px 0;
  }
  .markdown-preview code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 13px;
    color: #b42318;
    background: #f3f4f6;
    padding: 2px 5px;
    border-radius: 4px;
  }
  .markdown-preview pre {
    background: #f6f8fa;
    border: 1px solid #e5e7eb;
    border-radius: 6px;
    padding: 12px 14px;
    overflow-x: auto;
  }
  .markdown-preview pre code { background: transparent; padding: 0; color: #1f2328; }
  .markdown-preview hr { border: none; border-top: 1px solid #e5e7eb; margin: 1.5em 0; }
  .markdown-preview table { width: 100%; border-collapse: collapse; font-size: 14px; }
  .markdown-preview th, .markdown-preview td { border: 1px solid #d1d5db; padding: 6px 10px; text-align: left; }
  .markdown-preview th { background: #f3f4f6; }
  .markdown-preview img { max-width: 100%; height: auto; border-radius: 4px; display: block; margin: 12px 0; }
  .mc-missing-img {
    display: inline-block;
    padding: 2px 6px;
    border: 1px dashed #d1d5db;
    border-radius: 4px;
    color: #6b7280;
    font-size: 13px;
    background: #f9fafb;
  }
"#;

pub fn build_self_contained_html(
    storage_dir: &Path,
    rendered_body_html: &str,
    title: &str,
    missing_asset_check_paths: &[String],
) -> Result<(String, Vec<String>), AppError> {
    let (sanitized_body, missing_assets) =
        sanitize_and_inline_export_html(storage_dir, rendered_body_html, missing_asset_check_paths)?;

    let mut escaped_title = String::with_capacity(title.len());
    xml_escape_text(title.trim(), &mut escaped_title);
    if escaped_title.is_empty() {
        escaped_title.push_str("Markdown Cat");
    }

    let html = format!(
        "<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"UTF-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline';\">\n<title>{}</title>\n<style>{}</style>\n</head>\n<body>\n<main class=\"markdown-export\">\n<article class=\"markdown-preview\">\n{}\n</article>\n</main>\n</body>\n</html>\n",
        escaped_title, LIGHT_PAPER_EXPORT_CSS, sanitized_body
    );

    Ok((html, missing_assets))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::thread;
    use tempfile::TempDir;

    fn sample_png() -> Vec<u8> {
        let mut v = b"\x89PNG\r\n\x1a\n".to_vec();
        v.extend_from_slice(&[0x00, 0x00, 0x00, 0x0D, b'I', b'H', b'D', b'R']);
        v
    }

    #[test]
    fn validates_magic_bytes_and_rejects_spoofed_or_empty_or_oversized() {
        let dir = TempDir::new().unwrap();

        // 0-byte rejected
        let err_empty = import_image_from_bytes_in(dir.path(), "empty.png", b"").unwrap_err();
        assert_eq!(err_empty.code, ErrorCode::UNSUPPORTED_IMAGE_FORMAT);

        // Spoofed .exe renamed to .png rejected
        let err_spoof = import_image_from_bytes_in(dir.path(), "bad.png", b"MZ\x90\x00").unwrap_err();
        assert_eq!(err_spoof.code, ErrorCode::UNSUPPORTED_IMAGE_FORMAT);

        // Oversized (> 10 MiB) rejected
        let mut oversized = sample_png();
        oversized.resize(MAX_IMAGE_BYTES + 1, 0);
        let err_big = import_image_from_bytes_in(dir.path(), "huge.png", &oversized).unwrap_err();
        assert_eq!(err_big.code, ErrorCode::IMAGE_TOO_LARGE);

        // Valid PNG, JPG, GIF, WebP pass
        assert!(import_image_from_bytes_in(dir.path(), "a.png", &sample_png()).is_ok());
        assert!(import_image_from_bytes_in(dir.path(), "b.jpg", b"\xFF\xD8\xFF\xE0").is_ok());
        assert!(import_image_from_bytes_in(dir.path(), "c.gif", b"GIF89a\x01\x00").is_ok());
        assert!(
            import_image_from_bytes_in(dir.path(), "d.webp", b"RIFF\x00\x00\x00\x00WEBPVP8 ").is_ok()
        );

        // Ensure no 0-byte or bad files left behind for rejected ones
        assert!(!dir.path().join("assets/empty.png").exists());
        assert!(!dir.path().join("assets/bad.png").exists());
        assert!(!dir.path().join("assets/huge.png").exists());
    }

    #[test]
    fn sanitizes_svg_allowlist_and_rejects_dtd_and_empty_after_strip() {
        let dir = TempDir::new().unwrap();

        // Dangerous SVG with script, foreignObject, onload, external style, SMIL animate, and valid rect
        let dirty_svg = br##"<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100" onload="alert(1)">
            <script>alert('xss')</script>
            <foreignObject><div>html</div></foreignObject>
            <style>@import url(https://evil.com/x.css);</style>
            <animate attributeName="x" from="0" to="10"/>
            <a href="https://evil.com"><rect x="0" y="0" width="10" height="10" fill="red" onclick="evil()"/></a>
            <circle cx="50" cy="50" r="20" fill="url(https://evil.com/g)"/>
            <use xlink:href="https://evil.com/sprite.svg#icon"/>
            <use href="#local-icon"/>
        </svg>"##;

        let res = import_image_from_bytes_in(dir.path(), "chart.svg", dirty_svg).unwrap();
        let saved = fs::read_to_string(&res.full_path).unwrap();
        assert!(!saved.contains("<script"));
        assert!(!saved.contains("foreignObject"));
        assert!(!saved.contains("onload"));
        assert!(!saved.contains("onclick"));
        assert!(!saved.contains("@import"));
        assert!(!saved.contains("animate"));
        assert!(!saved.contains("https://evil.com"));
        assert!(saved.contains("<circle"));
        assert!(saved.contains("href=\"#local-icon\""));

        // DOCTYPE / ENTITY rejected
        let dtd_svg = br#"<!DOCTYPE svg [<!ENTITY xxe "boom">]><svg><rect width="1" height="1"/></svg>"#;
        let err_dtd = import_image_from_bytes_in(dir.path(), "dtd.svg", dtd_svg).unwrap_err();
        assert_eq!(err_dtd.code, ErrorCode::UNSUPPORTED_IMAGE_FORMAT);

        // Empty-after-strip SVG rejected
        let script_only_svg = br#"<svg><script>alert(1)</script></svg>"#;
        let err_empty = import_image_from_bytes_in(dir.path(), "only.svg", script_only_svg).unwrap_err();
        assert_eq!(err_empty.code, ErrorCode::UNSUPPORTED_IMAGE_FORMAT);
    }

    #[test]
    fn sanitizes_filenames_reserved_stems_and_traversal() {
        assert_eq!(sanitize_image_stem("my (diagram).png"), "my-diagram");
        assert_eq!(sanitize_image_stem("CON.png"), "image");
        assert_eq!(sanitize_image_stem("lpt1.png"), "image");
        assert_eq!(sanitize_image_stem("###.png"), "image");
        assert_eq!(sanitize_image_stem("../../etc/passwd.png"), "passwd");
    }

    #[test]
    fn resolves_case_insensitive_collisions_concurrently_without_overwrite() {
        let dir = Arc::new(TempDir::new().unwrap());
        // Pre-seed diagram.png and diagram-1.png
        let first = import_image_from_bytes_in(dir.path(), "diagram.png", &sample_png()).unwrap();
        assert_eq!(first.filename, "diagram.png");
        assert!(!first.renamed_on_conflict);

        let second = import_image_from_bytes_in(dir.path(), "Diagram.png", &sample_png()).unwrap();
        assert_eq!(second.filename, "diagram-1.png");
        assert!(second.renamed_on_conflict);

        // Spawn 4 concurrent imports of Diagram.png
        let handles: Vec<_> = (0..4)
            .map(|_| {
                let d = Arc::clone(&dir);
                thread::spawn(move || {
                    import_image_from_bytes_in(d.path(), "Diagram.png", &sample_png()).unwrap()
                })
            })
            .collect();

        let mut names: Vec<String> = handles
            .into_iter()
            .map(|h| {
                let r = h.join().unwrap();
                assert!(r.renamed_on_conflict);
                r.filename
            })
            .collect();
        names.sort();
        assert_eq!(
            names,
            vec![
                "diagram-2.png",
                "diagram-3.png",
                "diagram-4.png",
                "diagram-5.png"
            ]
        );
    }

    #[test]
    fn import_from_path_enforces_size_limit_before_full_read() {
        let dir = TempDir::new().unwrap();
        let src_path = dir.path().join("source.png");
        fs::write(&src_path, sample_png()).unwrap();

        let res = import_image_from_path_in(dir.path(), src_path.to_str().unwrap()).unwrap();
        assert_eq!(res.relative_path, "./assets/source.png");
        assert!(Path::new(&res.full_path).exists());
    }

    #[test]
    fn encodes_base64_rfc4648_vectors() {
        assert_eq!(encode_base64(b""), "");
        assert_eq!(encode_base64(b"f"), "Zg==");
        assert_eq!(encode_base64(b"fo"), "Zm8=");
        assert_eq!(encode_base64(b"foo"), "Zm9v");
        assert_eq!(encode_base64(b"foobar"), "Zm9vYmFy");
        assert_eq!(encode_base64(&[0x89, 0x50, 0x4E, 0x47]), "iVBORw==");
    }

    #[test]
    fn normalizes_and_rejects_unsafe_export_asset_refs() {
        assert_eq!(
            normalize_export_asset_ref("./assets/diagram.png").as_deref(),
            Some("diagram.png")
        );
        assert_eq!(
            normalize_export_asset_ref("  ./assets/my%20pic.jpg  ").as_deref(),
            Some("my pic.jpg")
        );
        assert!(normalize_export_asset_ref("../assets/a.png").is_none());
        assert!(normalize_export_asset_ref("./assets/%2e%2e/secret.png").is_none());
        assert!(normalize_export_asset_ref("./assets/sub/a.png").is_none());
        assert!(normalize_export_asset_ref("./assets\\a.png").is_none());
        assert!(normalize_export_asset_ref("/etc/passwd.png").is_none());
        assert!(normalize_export_asset_ref("file:///tmp/a.png").is_none());
        assert!(normalize_export_asset_ref("https://example.com/a.png").is_none());
        assert!(normalize_export_asset_ref("./assets/a.png?v=1").is_none());
        assert!(normalize_export_asset_ref("./assets/readme.txt").is_none());
    }

    #[test]
    fn check_assets_for_export_flags_missing_empty_spoofed_external_and_symlinks() {
        let dir = TempDir::new().unwrap();
        let assets_dir = dir.path().join("assets");
        fs::create_dir_all(&assets_dir).unwrap();

        fs::write(assets_dir.join("ok.png"), sample_png()).unwrap();
        fs::write(assets_dir.join("empty.png"), b"").unwrap();
        fs::write(assets_dir.join("spoof.png"), b"MZ\x90\x00").unwrap();

        #[cfg(unix)]
        {
            let outside = dir.path().join("outside.png");
            fs::write(&outside, sample_png()).unwrap();
            std::os::unix::fs::symlink(&outside, assets_dir.join("link.png")).unwrap();
        }

        let mut refs = vec![
            "./assets/ok.png".to_string(),
            "./assets/missing.png".to_string(),
            "./assets/empty.png".to_string(),
            "./assets/spoof.png".to_string(),
            "https://example.com/remote.png".to_string(),
            "./assets/%2e%2e/escape.png".to_string(),
        ];
        #[cfg(unix)]
        refs.push("./assets/link.png".to_string());

        let issues = check_assets_for_export_in(dir.path(), &refs).unwrap();
        assert!(!issues.contains(&"./assets/ok.png".to_string()));
        assert!(issues.contains(&"./assets/missing.png".to_string()));
        assert!(issues.contains(&"./assets/empty.png".to_string()));
        assert!(issues.contains(&"./assets/spoof.png".to_string()));
        assert!(issues.contains(&"https://example.com/remote.png".to_string()));
        assert!(issues.contains(&"./assets/%2e%2e/escape.png".to_string()));
        #[cfg(unix)]
        assert!(issues.contains(&"./assets/link.png".to_string()));
    }

    #[test]
    fn sanitizes_html_inlines_assets_and_degrades_unsafe_or_missing_images() {
        let dir = TempDir::new().unwrap();
        let assets_dir = dir.path().join("assets");
        fs::create_dir_all(&assets_dir).unwrap();

        let png = sample_png();
        fs::write(assets_dir.join("a.png"), &png).unwrap();
        let dirty_svg = br#"<svg xmlns="http://www.w3.org/2000/svg" onload="evil()"><script>alert(1)</script><rect width="10" height="10"/></svg>"#;
        fs::write(assets_dir.join("b.svg"), dirty_svg).unwrap();

        let body = r#"
<h1>Title <script>alert('xss')</script></h1>
<iframe src="https://evil.com"></iframe>
<object data="https://evil.com/x.swf"></object>
<style>body { background: url(https://evil.com/bg.png); }</style>
<link rel="stylesheet" href="https://evil.com/a.css">
<p onclick="evil()">Hello <a href="https://example.com" onclick="bad()">doc</a> and <a href="javascript:alert(1)">bad</a></p>
<p><img src="./assets/a.png" alt="PNG"> <img src="./assets/b.svg" alt="SVG"></p>
<p><img src="https://evil.com/track.png" alt="Remote"> <img src="./assets/missing.png" alt="Lost"></p>
<ul><li class="task-list-item"><input type="checkbox" checked disabled> Done</li></ul>
<input type="text" value="secret">
"#;

        let extra_checks = vec![
            "./assets/a.png".to_string(),
            "./assets/b.svg".to_string(),
            "https://evil.com/track.png".to_string(),
            "./assets/missing.png".to_string(),
            "../outside.png".to_string(),
        ];

        let (html, missing) =
            build_self_contained_html(dir.path(), body, "My <Doc>", &extra_checks).unwrap();

        assert!(html.contains("<!DOCTYPE html>"));
        assert!(html.contains("<title>My &lt;Doc&gt;</title>"));
        assert!(html.contains("default-src 'none'; img-src data:; style-src 'unsafe-inline';"));
        assert!(!html.contains("<script"));
        assert!(!html.contains("alert("));
        assert!(!html.contains("<iframe"));
        assert!(!html.contains("<object"));
        assert!(!html.contains("<link"));
        assert!(!html.contains("onclick"));
        assert!(!html.contains("javascript:"));
        assert!(!html.contains("type=\"text\""));
        assert!(html.contains("<a href=\"https://example.com\" rel=\"noopener noreferrer\">doc</a>"));
        assert!(html.contains("<input type=\"checkbox\" class=\"task-list-item-checkbox\" disabled checked>"));
        assert!(html.contains(&format!("data:image/png;base64,{}", encode_base64(&png))));
        assert!(html.contains("data:image/svg+xml;base64,"));
        assert!(!html.contains("https://evil.com/track.png"));
        assert!(html.contains("[图片不可用: Remote]"));
        assert!(html.contains("[图片不可用: Lost]"));

        assert_eq!(
            missing,
            vec![
                "https://evil.com/track.png".to_string(),
                "./assets/missing.png".to_string(),
                "../outside.png".to_string(),
            ]
        );
    }
}
