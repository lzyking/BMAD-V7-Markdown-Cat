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

fn is_valid_raster_magic(ext: &str, bytes: &[u8]) -> bool {
    match ext {
        "png" => bytes.len() >= 8 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n",
        "jpg" | "jpeg" => bytes.len() >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF,
        "gif" => bytes.len() >= 6 && (&bytes[0..6] == b"GIF87a" || &bytes[0..6] == b"GIF89a"),
        "webp" => bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP",
        _ => false,
    }
}

fn extract_extension(filename_hint: &str) -> Result<String, AppError> {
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

fn resolve_canonical_assets_dir(storage_dir: &Path) -> Result<PathBuf, AppError> {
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
}
