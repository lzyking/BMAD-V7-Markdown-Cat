---
title: "Epic 03 Contract — Portable Assets & Export Bridge"
owner: epic-03
status: final
updated: "2026-12-14"
---

# Epic 03 Contract — Portable Assets & Export Bridge

本文档为 [arch-epic-03.md](./arch-epic-03.md) 的规范性接口契约，扩展 [Epic 01 Contract](../../epic-01/arch-epic-01/contract.md)，定义 `Host Core`（`src-tauri/`）与 `Workspace UI`（`src/`）之间用于便携图片落盘、本地资源预览与 HTML/PDF 导出的 Tauri IPC Commands、DTO 与错误码。

## 1. Extended Error Codes (`AppError`)

在 `epic-01` `ErrorCode` 枚举基础上新增以下错误码（保持向后兼容）：

```typescript
export type ErrorCode =
  | "CONFIG_READ_FAILED"
  | "CONFIG_WRITE_FAILED"
  | "DIR_NOT_FOUND"
  | "DIR_NOT_WRITABLE"
  | "FILE_NOT_FOUND"
  | "FILE_READ_FAILED"
  | "FILE_WRITE_FAILED"
  | "INVALID_PATH"
  | "DIALOG_FAILED"
  | "UNSUPPORTED_IMAGE_FORMAT"
  | "IMAGE_TOO_LARGE"
  | "EXPORT_FAILED";
```

## 2. Data Transfer Objects (DTOs)

```typescript
export interface ImportImageResult {
  /** Final relative markdown path, e.g. "./assets/diagram.png" or "./assets/diagram-1.png" */
  relative_path: string;
  /** Final canonical file path on disk inside <storage_dir>/assets/ */
  full_path: string;
  /** Final filename inside assets/ */
  filename: string;
  /** True when a duplicate name existed and numeric suffix was appended */
  renamed_on_conflict: boolean;
}

export interface ExportHtmlResult {
  /** Saved .html absolute path, or null if user cancelled the native save dialog */
  saved_path: string | null;
  /** Relative ./assets/... paths referenced in markdown that were missing on disk */
  missing_assets: string[];
}
```

## 3. Host IPC Commands

### 3.1 `import_image_from_path(source_path: string) -> Result<ImportImageResult, AppError>`
- **触发场景**：编辑区拖拽本地图片文件。
- **校验规则**：
  - 校验扩展名与魔数（仅允许 `png`、`jpg`/`jpeg`、`webp`、`gif`、`svg`），不符返回 `UNSUPPORTED_IMAGE_FORMAT`。
  - 校验文件大小 `<= 10 * 1024 * 1024` bytes（10 MB），超出返回 `IMAGE_TOO_LARGE`。
- **落盘规则**：
  - 确保 `<storage_dir>/assets/` 目录存在。
  - 清洗原始文件名（保留安全字符，移除路径遍历与非法字符）。
  - 若 `<storage_dir>/assets/<name>.<ext>` 已存在，按 `<name>-1.<ext>`、`<name>-2.<ext>` 递增查找未占用名称，保留两份并置 `renamed_on_conflict = true`。
  - 通过临时文件写入 + 重命名落盘，并刷新 Tauri `assetProtocol` 目录授权范围至 `<storage_dir>/assets/`。

### 3.2 `import_image_from_bytes(filename_hint: string, bytes: Vec<u8>) -> Result<ImportImageResult, AppError>`
- **触发场景**：剪贴板粘贴图片（如截图无文件路径）或 `/` 快捷面板选择本地图片后读取。
- **校验与落盘规则**：同 `import_image_from_path`（大小限制 10 MB，格式按扩展名与文件头校验，同名自动追加 `-1` 序号）。

### 3.3 `pick_image_file() -> Result<Option<String>, AppError>`
- **触发场景**：`/` 快捷面板选择「插入图片」时调用系统原生文件选择器（过滤 `png, jpg, jpeg, webp, gif, svg`）。
- **返回值**：选中文件绝对路径，取消返回 `null`。

### 3.4 `export_html(default_filename: string, rendered_body_html: string, title: string, missing_asset_check_paths: Vec<string>) -> Result<ExportHtmlResult, AppError>`
- **触发场景**：顶栏「导出 → HTML」。
- **行为**：
  1. 解析 `rendered_body_html` 中指向 `./assets/<filename>` 的 `<img src="...">` 引用。
  2. 对存在于 `<storage_dir>/assets/` 内的合法图片读取字节并编码为 `data:image/<mime>;base64,...` 内联替换；若文件缺失或路径越界，记录至 `missing_assets`（不阻断导出）。
  3. 弹出系统原生「另存为」对话框（默认文件名 `<stem>.html`，过滤器 `*.html`）。
  4. 将完整自包含 HTML5 文档（含内联浅色可读 CSS 与 CSP-safe 无外链结构）原子写入目标路径。

### 3.5 `check_assets_for_export(asset_rel_paths: Vec<string>) -> Result<Vec<string>, AppError>`
- **触发场景**：顶栏「导出 → PDF」前检查当前文档引用的 `./assets/...` 是否存在缺失文件，返回缺失列表供前端展示非阻断警告；随后前端应用 `@media print` 浅色纸面样式并调用系统打印桥接（`window.print()`）。

## 4. Asset Preview Security & CSP

- `tauri.conf.json` 启用 `app.security.assetProtocol.enable = true`，并将 `app.security.csp` 的 `img-src` 扩展为：
  `img-src 'self' data: asset: https://asset.localhost`
- 每次 `init_workspace`、`validate_and_save_storage_dir` 与 `import_image_*` 成功时，Rust 宿主调用 `app.asset_protocol_scope().allow_directory(storage_dir.join("assets"), true)`，仅授权当前激活存储目录下的 `assets/` 子目录，严禁全局磁盘放行。
