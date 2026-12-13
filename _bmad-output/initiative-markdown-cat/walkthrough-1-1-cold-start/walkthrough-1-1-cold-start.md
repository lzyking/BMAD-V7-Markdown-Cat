# Walkthrough: Story 1.1 — Portable cold-start workspace and storage path setup

Target: commit `304ef74` (`feat(epic-01): portable cold-start workspace and storage path setup`)
Current block: **Block 1: Intent**

## Review Blocks

- [ ] **Block 1: Intent** *(in-progress, unchanged)*
- [ ] **Block 2: Broad strokes** *(unvisited, unchanged)*
- [ ] **Block 3: Slice — 存储配置、权限探针与原子持久化** *(unvisited, unchanged)*
- [ ] **Block 4: Slice — 冷启动与阻塞式路径模态框编排** *(unvisited, unchanged)*
- [ ] **Block 5: Slice — Obsidian Studio (`--mc-*`) 双栏壳与离线样式** *(unvisited, unchanged)*
- [ ] **Block 6: Periphery — 离线打包、CSP 与测试配置** *(unvisited, unchanged)*

---

## Block 1: Intent

> 来源：[story-portable-cold-start-workspace-and-storage-path-setup.md](../tickets/epic-01/tickets/story-portable-cold-start-workspace-and-storage-path-setup.md)

Scaffolds the Tauri v2 + TypeScript + Obsidian Studio (`--mc-*`) shell so non-admin macOS users launch offline in ≤ 1 s (`≤ 20 MB` bundle) and configure a valid storage folder in `~/.markdown-cat/config.json`.

- **E01-REQ-01 (OKR-1, OKR-3) — Portable offline bundle:** The Tauri Release build shall bundle all assets offline with `default-src 'self'` CSP under 20 MB.
- **E01-REQ-02 (OKR-2) — Zero-splash cold start:** WHEN launched on macOS, Host Core shall open the main dual-pane window within 1 second without a splash screen.
- **E01-REQ-03 — Storage config persistence:** Host Core shall read and preserve `~/.markdown-cat/config.json` with `~/Documents/MarkdownCat` as the default macOS folder.
- **E01-REQ-04 — Missing-path blocking modal:** IF `~/.markdown-cat/config.json` is absent or its folder is missing, THEN Workspace UI shall block editing until a valid folder is saved.
- **E01-REQ-05 — Unwritable folder rejection:** IF a selected storage folder lacks write permission, THEN the path modal shall display an error and stay open.

---

## Block 2: Broad strokes

按顺序打开以下 5 个入口，即可理解整体启动与路径门禁机制：

1. [src-tauri/src/main.rs](../../../src-tauri/src/main.rs#L6-L9) — 记录冷启动基准时间 `t0` 并拉起 Tauri Host。
2. [src-tauri/src/lib.rs](../../../src-tauri/src/lib.rs#L11-L26) — 注册 `dialog` 插件、管理 `StartupState` 并暴露 5 个 IPC 命令。
3. [src-tauri/src/commands.rs](../../../src-tauri/src/commands.rs#L26-L87) — 提供初始化校验、目录保存、原生文件夹选择、空白命名分配与 UI 就绪遥测。
4. [src/main.ts](../../../src/main.ts#L62-L120) — 挂载双栏工作区空壳，调用 `initWorkspace()` 决定直接解锁或弹出阻塞模态框。
5. [src/components/path-modal.ts](../../../src/components/path-modal.ts#L19-L136) — 阻断式存储路径模态框，处理原生选夹、权限报错展示与确认解锁。

---

## Block 3: Slice — 存储配置、权限探针与原子持久化

`config.rs` 将纯路径逻辑（`config_path` / `home_dir` 注入）与 Tauri 命令解耦：读取 `~/.markdown-cat/config.json` 时通过 `#[serde(flatten)]` 保留未知扩展字段，将 `split_ratio` 钳位至 `[0.25, 0.75]`，对目标目录执行临时文件写入-`sync_all`-删除探针，并通过同目录临时文件 + `sync_all` + `rename` 原子落盘配置；空白文档命名仅在内存中分配 `YYYYMMDD-HHMMSS.md`（冲突递增 `-1`）。

- [src-tauri/src/config.rs](../../../src-tauri/src/config.rs#L12-L44) — `StorageConfig`、`WorkspaceInitPayload`、`DocumentTarget` 定义与未知字段保留。
- [src-tauri/src/config.rs](../../../src-tauri/src/config.rs#L88-L122) — `probe_dir_writable` 临时文件写入与清理探针。
- [src-tauri/src/config.rs](../../../src-tauri/src/config.rs#L146-L200) — `write_config_atomic` 原子写盘实现。
- [src-tauri/src/config.rs](../../../src-tauri/src/config.rs#L241-L335) — `validate_and_save_storage_dir_at`（仅自动创建默认目录）与 `allocate_blank_filename_in`。
- [src-tauri/src/error.rs](../../../src-tauri/src/error.rs#L3-L30) — `ErrorCode` 与 `{ code, message }` 错误信封。

---

## Block 4: Slice — 冷启动与阻塞式路径模态框编排

应用启动时前端先渲染带有 `data-blocked="true"` 的工作区骨架，再通过强类型 IPC 客户端调用 `init_workspace`；若配置缺失、损坏或目录无效，模态框保持打开并禁用编辑区交互，直到用户选定可写目录并通过 `validate_and_save_storage_dir` 持久化后才解锁并上报 `report_ui_ready`。

- [src/ipc/client.ts](../../../src/ipc/client.ts#L31-L83) — Tauri `invoke` 强类型封装与 `AppError` 提取。
- [src/components/path-modal.ts](../../../src/components/path-modal.ts#L87-L135) — 原生选择器回调与写权限失败时保持弹窗并渲染错误提示。
- [src/main.ts](../../../src/main.ts#L76-L120) — `unlockWorkspace` 与冷启动异常回退路径。
- [src-tauri/src/commands.rs](../../../src-tauri/src/commands.rs#L80-L87) — `report_ui_ready` 单次输出 `[telemetry] cold_start_ms=<n>`。

---

## Block 5: Slice — Obsidian Studio (`--mc-*`) 双栏壳与离线样式

界面遵循 `DESIGN.md` 与 `EXPERIENCE.md`，使用全系统原生字体栈与 `--mc-*` 变量构建 34px 顶栏、50%/50% 双栏占位容器、24px 状态栏及模态框遮罩，确保零外部字体或网络资源依赖。

- [src/styles/tokens.css](../../../src/styles/tokens.css#L1-L30) — `--mc-*` 颜色、字体栈、圆角与布局尺寸变量。
- [src/styles/workspace.css](../../../src/styles/workspace.css#L18-L296) — 顶栏/双栏/状态栏与 `.scrim` / `.path-modal` 样式及阻塞态 `pointer-events: none`。

---

## Block 6: Periphery — 离线打包、CSP 与测试配置

- [package.json](../../../package.json#L1-L24) — Vite 6、TypeScript 5.7、Vitest 与 Tauri v2 JS 依赖。
- [vite.config.ts](../../../vite.config.ts#L1-L28) & [tsconfig.json](../../../tsconfig.json#L1-L20) & [index.html](../../../index.html#L1-L12) — 静态离线前端构建配置。
- [src-tauri/Cargo.toml](../../../src-tauri/Cargo.toml#L1-L31) — Release 体积优化配置（`opt-level = "z"`、`lto = true`、`codegen-units = 1`、`strip = true`）。
- [src-tauri/tauri.conf.json](../../../src-tauri/tauri.conf.json#L1-L39) & [src-tauri/capabilities/default.json](../../../src-tauri/capabilities/default.json#L1-L10) — `default-src 'self'` 离线 CSP、无 Splash 窗口与 dialog 权限。
- [src/main.test.ts](../../../src/main.test.ts#L1-L109) & [src-tauri/src/config.rs](../../../src-tauri/src/config.rs#L337-L518) — 前端 Vitest 与 Rust 单元测试覆盖 I/O 边界矩阵。
