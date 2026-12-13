---
title: "Epic 01 Contract — StorageConfig & Host IPC Commands"
owner: epic-01
status: final
updated: "2026-12-13"
---

# Epic 01 Contract — StorageConfig & Host IPC Commands

本文档为 [arch-epic-01.md](./arch-epic-01.md) 的规范性接口契约，定义 `Host Core`（`src-tauri/`）与 `Workspace UI`（`src/`）之间的 Tauri IPC Commands、数据结构与错误码枚举。

## 1. Persistent Schema: `StorageConfig`

存储路径：`~/.markdown-cat/config.json`（macOS）

```json
{
  "version": 1,
  "storage_dir": "/Users/alice/Documents/MarkdownCat",
  "split_ratio": 0.5
}
```

- **Unknown fields preservation**：Host Core 反序列化与序列化时必须使用 `#[serde(flatten)] extra: BTreeMap<String, serde_json::Value>`，确保 `epic-02`（如 `theme`）或 `epic-03` 写入的扩展字段不被丢弃。

## 2. Error Envelope: `AppError`

所有 Tauri Command 返回 `Result<T, AppError>`：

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
  | "DIALOG_FAILED";

export interface AppError {
  code: ErrorCode;
  message: string;
}
```

## 3. Data Transfer Objects (DTOs)

```typescript
export interface StorageConfig {
  version: number;
  storage_dir: string;
  split_ratio: number;
  [key: string]: unknown;
}

export interface WorkspaceInitPayload {
  config: StorageConfig | null;
  default_dir: string;
  is_dir_valid: boolean;
  validation_error: AppError | null;
}

export interface DocumentTarget {
  filename: string;   // e.g. "20261213-154800.md" or "20261213-154800-1.md"
  full_path: string;  // canonical absolute path inside storage_dir
}

export interface SaveResult {
  full_path: string;
  mtime_ms: number;
}

export interface DocumentListItem {
  filename: string;
  full_path: string;
  mtime_ms: number;
}

export interface DocumentContent {
  filename: string;
  full_path: string;
  content: string;
  mtime_ms: number;
}
```

## 4. Tauri IPC Commands

| Command | Arguments | Return (`Promise<T>`) | Behavioral Guarantees |
| :--- | :--- | :--- | :--- |
| `init_workspace` | `—` | `WorkspaceInitPayload` | 同步读取 `config.json`；若缺失或目标目录不存在/不可写，返回 `is_dir_valid: false` 与推荐 `default_dir`（`~/Documents/MarkdownCat`） |
| `validate_and_save_storage_dir` | `{ path: string }` | `StorageConfig` | 若目标为默认推荐路径且不存在则尝试创建；执行临时文件写删探针校验可写性；保留未知字段原子写入 `config.json` |
| `pick_storage_dir` | `—` | `string \| null` | 呼出原生目录选择框；取消返回 `null` |
| `update_split_ratio` | `{ ratio: number }` | `number` | 钳位至 `[0.25, 0.75]` 后原子更新 `config.json` |
| `allocate_blank_filename` | `—` | `DocumentTarget` | 按本地时间生成 `YYYYMMDD-HHMMSS.md`，若同秒文件已存在则追加 `-1`, `-2`... |
| `save_document` | `{ path: string, content: string }` | `SaveResult` | 校验 `path` 位于当前 `storage_dir` 内且以 `.md` 结尾；写入 `.markdown-cat-tmp-<uuid>` → `sync_all` → `rename` 覆盖 |
| `list_documents` | `—` | `DocumentListItem[]` | 仅扫描当前 `storage_dir` 顶层非隐藏 `.md` 文件，按 `mtime_ms` 降序返回 |
| `read_document` | `{ path: string }` | `DocumentContent` | 校验 `path` 位于当前 `storage_dir` 内，读取 UTF-8 文本与 `mtime_ms` |
