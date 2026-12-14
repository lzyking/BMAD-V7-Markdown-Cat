---
title: "Epic 03 Technical Design — Win10/11 跨平台与便携图片/导出扩展"
template: arch-epic
status: final
created: "2026-12-14"
updated: "2026-12-14"
sources:
  - ../epic-03.md
  - ../prd-epic-03/prd-epic-03.md
  - ../../../arch-spine-markdown-cat/arch-spine-markdown-cat.md
  - ../../../ux-system-markdown-cat/EXPERIENCE.md
companions:
  - ./contract.md
---

# Epic 03 Technical Design — Win10/11 跨平台与便携图片/导出扩展

## Table of Contents
- [Context and inherited spine](#context-and-inherited-spine)
- [Codebase grounding](#codebase-grounding)
- [Story seam contracts](#story-seam-contracts)
- [Data schema and migrations](#data-schema-and-migrations)
- [Component and state flows](#component-and-state-flows)
- [Invariants and decisions](#invariants-and-decisions)
- [Stack](#stack)
- [Spine impact and deferred](#spine-impact-and-deferred)
- [Open questions](#open-questions)

## Context and inherited spine
- **Upstream Links**: [epic-03.md](../epic-03.md), [prd-epic-03.md](../prd-epic-03/prd-epic-03.md), [arch-spine-markdown-cat.md](../../../arch-spine-markdown-cat/arch-spine-markdown-cat.md)
- **Owned Capabilities**: `CAP-1`（纯绿色单文件免安装与完全离线运行）、`CAP-3`（用户目录路径配置、默认推荐与缺失重设）、`CAP-7`（便携图片插入与 PDF/HTML 导出）
- **Driving Requirements**: `E03-REQ-01`..`E03-REQ-14`
- **Target OKR Bands**: `OKR-1 -> Excellent`（MacBook Pro 与 Win10/11 均 100% 免安装运行）、`OKR-3 -> Good`（单文件体积 ≤ 20 MB）
- **Binding Invariants**: `INV-1`（纯绿色单文件）、`INV-2`（零注册表与受保护目录写入）、`INV-3`（完全离线运行）、`INV-4`（用户目录配置与启动路径校验）、`INV-6`（标准 Markdown 自动落盘）
- **Inherited Spine Decisions**: `AD-1`（Tauri 2.x + Rust 单文件壳）、`AD-2`（CodeMirror 6 + markdown-it 主线程管线）、`AD-3`（`~/.markdown-cat/config.json` 与同级 `assets/`）、`AD-4`（严格离线 CSP）、`AD-5`（原子写盘）、`AD-6`（零启动页冷启动）

## Codebase grounding
- **`src-tauri/src/config.rs`**: 已包含跨平台用户目录读取（Windows `USERPROFILE` / macOS `HOME`）与 `default_storage_dir(home_dir)`（`<home>/Documents/MarkdownCat`），以及 `#[serde(flatten)] extra` 未知字段保留。
- **`src-tauri/src/commands.rs` & `src-tauri/src/lib.rs`**: 注册 `init_workspace`、`save_document` 等 10 个 IPC 命令，使用 `tauri_plugin_dialog` 与统一 `AppError`。
- **`src-tauri/tauri.conf.json` & `src-tauri/capabilities/default.json`**: 当前 `csp` 为 `img-src 'self' data:`，尚未启用 `assetProtocol`；权限仅含 `dialog:allow-open`，未含 `dialog:allow-save`。
- **`src/preview/markdown-preview.ts`**: 使用 `markdown-it`（`html: false`）与 `isSafeUri` 校验链接；当前 `ALLOWED_DATA_IMAGE_RE` 仅允许 `png|jpeg|jpg|gif|webp`（未包含 `svg+xml`），且未将相对 `./assets/...` 重写为 Tauri 本地资源 URL。
- **`src/workspace/slash-commands.ts` & `src/main.ts`**: 已实现 `/` 快捷语法面板与顶部菜单栏，可直接扩展「插入图片」命令与顶栏「导出」菜单。

## Story seam contracts
详细接口签名、DTO 与错误码定义见伴随契约 [contract.md](./contract.md)（对应父级架构索引 `Portable Assets & Export Bridge`）：
- **图片导入契约**：`import_image_from_path`（拖拽）、`import_image_from_bytes`（粘贴）、`pick_image_file`（`/` 面板），返回 `ImportImageResult`（`relative_path`, `full_path`, `filename`, `renamed_on_conflict`）。
- **导出契约**：`export_html`（Base64 内联 `./assets/` + 原生另存为对话框，返回 `ExportHtmlResult`）与 `check_assets_for_export`（PDF 打印前缺失资源检测）。
- **预览协议契约**：`tauri.conf.json` 开启 `assetProtocol`，Rust 宿主在工作区初始化与插图时动态授权 `asset_protocol_scope().allow_directory(storage_dir/assets, true)`；前端渲染器仅对 `./assets/<filename>` 相对路径调用 `convertFileSrc` 映射。

## Data schema and migrations
本 Epic 不新增数据库表，仅扩展文件系统目录约定：
- **图片资源目录**：`<storage_dir>/assets/`，按需懒创建（首次成功插入图片时创建）。
- **同名冲突命名规则**：`<stem>.<ext>` 存在时依次尝试 `<stem>-1.<ext>`、`<stem>-2.<ext>`，保留原文件不覆盖。
- **StorageConfig**：沿用 `version: 1`，无结构迁移需求。

## Component and state flows
```mermaid
sequenceDiagram
    actor Author
    participant UI as Workspace UI (src/)
    participant Host as Host Core (src-tauri/)
    participant FS as Local FS (<storage_dir>/assets/)

    Author->>UI: 拖拽 / 粘贴 / '/' 选择图片
    UI->>Host: import_image_from_path / import_image_from_bytes
    Host->>Host: 校验格式(PNG/JPG/WEBP/GIF/SVG) & 大小(<=10MB)
    alt 格式不支持或超限
        Host-->>UI: AppError(UNSUPPORTED_IMAGE_FORMAT | IMAGE_TOO_LARGE)
        UI-->>Author: 顶栏/Toast 提示拒绝原因
    else 校验通过
        Host->>FS: 检查重名(若冲突则追加 -1)并原子写入 assets/
        Host->>Host: asset_protocol_scope().allow_directory(assets/)
        Host-->>UI: ImportImageResult(relative_path, renamed_on_conflict)
        UI->>UI: 光标处插入 ![alt](./assets/...) & 右栏 convertFileSrc 渲染
    end
```

## Invariants and decisions

### AD-11 — Windows 单文件交付与 WebView2 缺失离线降级
- **Binds:** `E03-REQ-01`, `E03-REQ-02`, `E03-REQ-03`, `OKR-1`, `OKR-3`, `INV-1`, `INV-2`, `INV-3`
- **Prevents:** 捆绑 150 MB+ WebView2 Fixed Runtime 导致单文件体积突破 `OKR-3`（≤ 20 MB），或缺失运行环境时静默崩溃。
- **Rule:** Windows 发布产物采用 `tauri build --no-bundle` 仅生成单文件 `.exe`，依赖系统预装 WebView2 Evergreen；启动入口在创建窗口前检测 WebView2 可用性，若缺失则调用 Win32 原生消息框展示离线友好提示并安全退出，禁止发起网络下载。
- **Why:** 满足 `OKR-3` ≤ 20 MB 与 `INV-3` 零外网请求要求。

### AD-12 — 作用域受限的 Tauri Asset Protocol 本地图片预览
- **Binds:** `E03-REQ-07`, `INV-3`
- **Prevents:** 放开宽泛 `file://` 或全盘 `assetProtocol` 导致离线 CSP 边界被突破，或大图片转 Base64 拖慢实时渲染（`OKR-4`）。
- **Rule:** `tauri.conf.json` 启用 `assetProtocol` 并仅在 `img-src` 中追加 `asset: https://asset.localhost`；Rust 宿主仅对当前激活的 `<storage_dir>/assets/` 目录授予只读作用域，前端 `markdown-preview.ts` 仅将 `./assets/<filename>` 相对链接转换为 `convertFileSrc` URL。
- **Why:** 兼顾严格离线 CSP 安全与多图实时预览性能。

### AD-13 — 自包含 HTML 单文件内联与原位浅色纸面 PDF 打印
- **Binds:** `E03-REQ-09`, `E03-REQ-10`, `E03-REQ-11`, `E03-REQ-12`, `OKR-3`, `INV-3`
- **Prevents:** 引入无头浏览器/重型 PDF 库导致二进制体积暴涨（违反 `OKR-3`），或深色主题直接打印出黑底白字不可读 PDF。
- **Rule:** HTML 导出由 Rust 宿主将 `./assets/` 图片内联为 Base64 `data:` URI 并通过原生另存为对话框写入单文件 `.html`；PDF 导出采用 `@media print` 强制覆盖 `--mc-*` 变量为白底黑字纸面样式并调用系统原生打印桥接（`window.print()`）。
- **Why:** 零额外二进制体积增量（守住 ≤ 20 MB），同时保证导出 HTML 完全自包含与 PDF 纸面可读性。

### AD-14 — 严格魔数校验与相对路径沙箱清洗
- **Binds:** `E03-REQ-05`, `E03-REQ-06`, `E03-REQ-08`, `E03-REQ-12`
- **Prevents:** 伪造扩展名文件或 `../` 路径穿越读取 `<storage_dir>/assets/` 之外的本地敏感文件。
- **Rule:** Host Core 导入图片时同时校验扩展名、文件头特征（SVG 验证 `<svg` 根标签且禁止内联 `<script>` 执行上下文）与 `<= 10 MB` 体积；导出内联与预览映射仅解析标准化的 `./assets/<filename>`，拒绝任何包含 `..` 或绝对路径的引用。

## Stack
沿用 `arch-spine-markdown-cat.md` 既有技术栈（Tauri 2.x + Rust + Vite + CodeMirror 6 + `markdown-it`），**零新增重型第三方依赖**：
- `tauri-plugin-dialog`（已有依赖，扩展 `.save_file()` 与 `.pick_file()`）
- `base64`（可选轻量 crate 或 20 行标准库实现，用于 HTML 导出图片 Base64 内联，保持零膨胀）
- Windows 条件编译 `windows-sys`（或轻量 Win32 `MessageBoxW` FFI，仅用于 WebView2 缺失提示，不引入重型 SDK）

## Spine impact and deferred
- **Spine Impact**: 已将 [arch-spine-markdown-cat.md](../../../arch-spine-markdown-cat/arch-spine-markdown-cat.md#contract-index) 中 `Portable Assets & Export Bridge` 状态从 `Planned` 更新为 `Defined`，指向 `tickets/epic-03/arch-epic-03/contract.md`。
- **Deferred to `bmad-build`**: 各 Story 的具体 Rust/TS 文件拆分、单元测试用例（如 Windows 路径边界测试、Base64 内联测试）及 CSS `@media print` 细节样式由构建阶段按活代码落地。

## Open questions
None
