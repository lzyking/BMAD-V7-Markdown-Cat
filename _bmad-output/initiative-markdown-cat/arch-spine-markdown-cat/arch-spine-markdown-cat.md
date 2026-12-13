---
title: "Markdown Cat — Architecture Spine"
template: arch-spine
label: "Architecture Spine"
version: 1.0.0
category: delivery
status: final
created: "2026-12-13"
updated: "2026-12-13"
sources:
  - ../initiative-markdown-cat.md
  - ../prd-markdown-cat/prd-markdown-cat.md
---

# Markdown Cat — Architecture Spine

## Table of Contents
- [Context and inherited invariants](#context-and-inherited-invariants) — 驱动文档、OKR 量化边界、硬不变量与共享名词
- [Coupling radar](#coupling-radar) — 跨 E01/E02/E03 的耦合信号梳理
- [Design paradigm and boundaries](#design-paradigm-and-boundaries) — Tauri 两层架构、模块所有权与依赖方向图
- [Invariants and decisions](#invariants-and-decisions) — AD-1 至 AD-6 核心架构决策
- [Consistency conventions](#consistency-conventions) — 配置路径、命名、IPC 错误与样式变量约定
- [Stack](#stack) — 经核验的技术栈与版本基线
- [Structural seed and operations](#structural-seed-and-operations) — 打包交付、性能基线门禁、目录骨架与实体关系图
- [Contract index](#contract-index) — 跨 Epic 契约索引
- [Capability map](#capability-map) — E01–E03 能力与模块映射
- [Explicitly deferred decisions](#explicitly-deferred-decisions) — 下放至各 Epic 详设的决策边界

## Context and inherited invariants
- **驱动文档**：[initiative-markdown-cat.md](../initiative-markdown-cat.md)、[prd-markdown-cat.md](../prd-markdown-cat/prd-markdown-cat.md)（`status: final`）。
- **现状**：纯绿地项目（仓库内尚无应用源码）。
- **核心 OKR 边界**：
  - **受控免安装运行率（OKR-1）**：Passable MacBook Pro 无管理员权限 100% 运行；Good MacBook Pro + U 盘直拷即跑 100% 通过；Excellent MacBook Pro 与 Win10/11 均 100% 免安装运行。
  - **冷启动耗时（OKR-2）**：Passable ≤ 2 s；Good ≤ 1 s；Excellent ≤ 0.5 s。
  - **单文件体积（OKR-3）**：Passable ≤ 50 MB；Good ≤ 20 MB；Excellent ≤ 10 MB。
  - **所见即所得延迟（OKR-4）**：Passable ≤ 100 ms；Good ≤ 30 ms；Excellent ≤ 16 ms（万字文档基准）。
  - **自动存盘零丢失（OKR-5）**：Passable 停笔 ≤ 2 s 自动保存 `.md`；Good 停笔 ≤ 1 s 自动保存，零丢失；Excellent 实时防抖落盘且具备异常恢复。
- **硬不变量（Invariants）**：
  - 纯绿色单文件交付（[INV-1](../prd-markdown-cat/prd-markdown-cat.md#invariants)）
  - 零系统注册表与受保护目录写入（[INV-2](../prd-markdown-cat/prd-markdown-cat.md#invariants)）
  - 完全离线运行（[INV-3](../prd-markdown-cat/prd-markdown-cat.md#invariants)）
  - 用户目录配置与启动路径校验（[INV-4](../prd-markdown-cat/prd-markdown-cat.md#invariants)）
  - 单一纯净工作界面（[INV-5](../prd-markdown-cat/prd-markdown-cat.md#invariants)）
  - 标准 Markdown 自动落盘（[INV-6](../prd-markdown-cat/prd-markdown-cat.md#invariants)）
- **共享核心名词**：`MarkdownDocument`、`StorageConfig`、`EditorWorkspace`、`SlashCommand`（E02）、`ThemePreset`（E02）、`ExportArtifact`（E03）。

## Coupling radar
从 PRD 各 Epic `Saved for this epic` 梳理出的跨 Epic 耦合信号：
- **用户目录配置与路径校验（E01 → E02, E03）**：`E01` 建立的 `~/.markdown-cat/config.json` 需预留向后兼容字段，以承载 `E01` 的存储路径/分屏比例、`E02` 的 `ThemePreset` 选中态，以及 `E03` 的 Windows 默认路径推荐。
- **双栏编辑与渲染引擎契约（E01 → E02, E03）**：`E01` 选定的左栏源码 + 右栏 HTML 实时预览架构，必须支持 `E02` 的 `/` 快捷命令插入、CSS 变量多 Theme 切换、字数统计与行号同步滚动，以及 `E03` 的本地相对路径图片（`assets/`）渲染与 HTML/PDF 导出。
- **纯绿色单文件与零残留交付边界（E01 → E03）**：`E01` 确定的单文件打包与离线资源内嵌策略需能平移至 `E03` 的 Win10/11 `--no-bundle` 绿色免安装交付（无安装器、无注册表写入、不内嵌 150 MB+ 离线运行时）。

## Design paradigm and boundaries
采用**本地桌面单机两层架构（Tauri v2 Rust 宿主层 + 轻量 TypeScript WebView 表现层）**，依赖严格单向：表现层通过显式注册的 Tauri IPC Command 调用宿主层，禁止前端绕过沙箱直接访问系统资源或发起任何外网请求。

- **Host Core（`src-tauri/`，Rust）**：
  - 唯一拥有 `StorageConfig` 的持久化与校验权（读写 `~/.markdown-cat/config.json` / `%USERPROFILE%\.markdown-cat\config.json`）。
  - 唯一拥有 `MarkdownDocument` 的磁盘 I/O（自动命名 `YYYYMMDD-HHMMSS.md`、原子写入、历史文件列表与读取）。
  - 负责原生目录/文件选择对话框，以及 `E03` 的 `assets/` 图片本地拷贝与原生打印/PDF 导出桥接。
- **Workspace UI（`src/`，TypeScript + WebView）**：
  - 唯一拥有 `EditorWorkspace` 内存态（CodeMirror 6 编辑缓冲、可拖拽分屏比例、`markdown-it` 实时 HTML 渲染、`E02` `SlashCommand` 面板、`ThemePreset` CSS Token 切换与字数统计）。
  - 仅在前端主线程完成 Markdown 解析与渲染（无 IPC 序列化往返开销），并通过防抖异步通知 Host Core 落盘。
- **Telemetry Hooks（本地性能探针，无外发）**：
  - 在 Rust `main` 入口记录启动时间戳至 WebView `DOMContentLoaded` / 编辑器就绪事件，在 Debug/基准测试模式下输出冷启动耗时（校验 `OKR-2`）。
  - 在前端 `EditorView.updateListener` 记录 `markdown-it` 渲染耗时（校验 `OKR-4`）。

```mermaid
flowchart LR
    UI["Workspace UI<br/>(CodeMirror 6 + markdown-it)"] -->|Tauri IPC Commands| Host["Host Core<br/>(Rust / src-tauri)"]
    Host -->|Read/Write| Config["User Config<br/>(~/.markdown-cat/config.json)"]
    Host -->|Atomic Write/Read| Docs["Active Storage Folder<br/>(*.md & assets/)"]
    Host -->|Native Dialog / Print| OS["OS Shell<br/>(WebKit / WebView2)"]
```

## Invariants and decisions

### AD-1 — Tauri v2 单文件跨平台壳
- **Binds:** `E01, E03`
- **Prevents:** 使用 Electron（体积 > 100 MB 击穿 `OKR-3`）或为 Mac/Win 分别维护两套完全独立的原生 UI 代码库。
- **Rule:** 采用 Tauri v2 复用系统原生 WebKit（macOS）与 WebView2 Evergreen（Windows 10/11）；Release 构建启用 `opt-level = "z"`、`lto = true`、`codegen-units = 1` 与 `strip = true`，macOS 交付绿色 `.app` 包，Windows 交付 `--no-bundle` 单 `.exe`，确保体积 ≤ 20 MB（`OKR-3` Good）且冷启动 ≤ 1 s（`OKR-2` Good）。
- **Why:** 实测 Tauri v2 裸产物在 5–15 MB 区间，且能通过 CSS/DOM 天然支撑 `E02` 多主题与 `E03` HTML/PDF 导出；前提是 Windows 目标机具备系统自带的 WebView2 Evergreen（不内嵌 150 MB+ Fixed Runtime）。

### AD-2 — 纯离线与零外网拦截
- **Binds:** `all`
- **Prevents:** 运行时加载 CDN 字体/脚本、遥测上报或在线自动更新检查。
- **Rule:** 所有前端依赖、图标与本地字体均打包进静态资源并内嵌于二进制；`tauri.conf.json` 配置严格 CSP（`default-src 'self'`，禁止外部 `http:`/`https:` 请求），严格满足 [INV-3](../prd-markdown-cat/prd-markdown-cat.md#invariants)。

### AD-3 — 用户目录配置与分平台默认路径
- **Binds:** `E01, E02, E03`
- **Prevents:** 写入 Windows 注册表、OS 受保护目录，或将配置写在可执行文件同级目录（导致 U 盘只读或跨机路径失效）。
- **Rule:** 配置文件固定存储于用户主目录 `~/.markdown-cat/config.json`（Windows 为 `%USERPROFILE%\.markdown-cat\config.json`），采用可向后兼容的 JSON 结构。默认文档目录 macOS 推荐 `~/Documents/MarkdownCat`，Windows 推荐 `%USERPROFILE%\Documents\MarkdownCat`；每次启动必检活跃目录存在性，缺失即弹窗引导重设（[INV-2](../prd-markdown-cat/prd-markdown-cat.md#invariants)、[INV-4](../prd-markdown-cat/prd-markdown-cat.md#invariants)）。

### AD-4 — 双栏职责分离与主线程同步渲染
- **Binds:** `E01, E02`
- **Prevents:** 左栏行内富文本编辑器的光标状态同步复杂度，以及每次键入跨越 Rust IPC 渲染带来的序列化延迟。
- **Rule:** 左栏使用 CodeMirror 6 编辑纯 Markdown 源码，右栏在 WebView 主线程使用 `markdown-it` 实时渲染 HTML 预览。万字文档键入到右栏更新延迟控制在 ≤ 30 ms（`OKR-4` Good），并为 `E02` `/` 快捷指令与行号同步滚动保留源码行映射锚点。

### AD-5 — 时间戳自动命名与原子防抖落盘
- **Binds:** `E01`
- **Prevents:** 强退或拔出 U 盘时半写状态损坏 `.md` 文件，或空白新文件命名冲突。
- **Rule:** 每次启动生成空白新文件时，按 `YYYYMMDD-HHMMSS.md` 规则自动命名；用户编辑停笔防抖 ≤ 500 ms 后触发 Rust 宿主执行“写入同目录临时文件 → `fsync` → 原子重命名覆盖”落盘，满足 `OKR-5` Good（≤ 1 s 零丢失）与 [INV-6](../prd-markdown-cat/prd-markdown-cat.md#invariants)。

### AD-6 — 零启动页单窗口冷启动
- **Binds:** `E01`
- **Prevents:** 使用 Splash Screen、欢迎引导弹窗或后台常驻服务掩盖启动耗时。
- **Rule:** Rust 启动阶段仅同步读取 `config.json` 并校验目录存在性，随即直接展示唯一双栏主工作区窗口（[INV-5](../prd-markdown-cat/prd-markdown-cat.md#invariants)），确保冷启动耗时 ≤ 1 s（`OKR-2` Good）。

## Consistency conventions

| Concern | Convention |
| :--- | :--- |
| **配置文件路径** | 固定 `~/.markdown-cat/config.json`（Windows `%USERPROFILE%\.markdown-cat\config.json`），未知字段读取时保留不丢弃 |
| **文档自动命名** | `YYYYMMDD-HHMMSS.md`（本地时区，若同秒冲突追加 `-1` 后缀） |
| **IPC 错误信封** | Rust Command 统一返回 `Result<T, AppError>`，序列化为 `{ "code": string, "message": string }` |
| **自动存盘防抖** | 编辑器变更后 500 ms 防抖落盘，切换文档或关闭窗口前强制 flush |
| **CSS 主题变量** | 全局样式变量统一使用 `--mc-*` 前缀（如 `--mc-bg`、`--mc-fg`、`--mc-accent`），为 `E02` Antigravity 多主题预留 |
| **相对资源路径** | `E03` 图片统一存放于当前 `.md` 同级 `assets/` 目录，Markdown 内使用 `./assets/<filename>` 相对引用 |

## Stack

| Name | Version | Role |
| :--- | :--- | :--- |
| **Tauri (`tauri` / `@tauri-apps/api`)** | `2.13.0` | 跨平台桌面壳、原生系统对话框与 IPC 桥接 |
| **Rust** | `stable (2021 edition)` | 宿主层文件 I/O、配置管理与原子落盘 |
| **TypeScript + Vite** | `TS 5.x` + `Vite latest` | 前端类型安全与极速静态资源打包 |
| **CodeMirror 6** | `6.x`（`codemirror`, `@codemirror/lang-markdown`） | 左栏纯 Markdown 源码编辑器与未来 `/` 命令挂载 |
| **markdown-it** | `15.0.3+` | 右栏主线程实时 Markdown → HTML 渲染引擎 |

## Structural seed and operations
- **构建与交付形态**：
  - **V1（macOS）**：`tauri build` 生成绿色 `.app` 包（单架构 `arm64` 或 Universal，目标 ≤ 20 MB），支持直接拖入 U 盘或 `/Applications` 免安装双击运行。
  - **V2（Windows 10/11）**：`tauri build --no-bundle` 生成独立绿色 `.exe`，依赖系统预装 WebView2 Evergreen，零安装器、零注册表写入。
- **运维与门禁边界（本地单机零服务端成本）**：
  - 每次发版前必须通过 4 项硬性门禁：产物磁盘体积检查（`OKR-3` ≤ 20 MB）、冷启动计时（`OKR-2` ≤ 1 s）、万字文档连续键入渲染基准（`OKR-4` ≤ 30 ms）、以及强退前停笔 1 s 落盘完整性校验（`OKR-5`）。
- **最小目录骨架**：
  ```text
  markdown-cat/
  ├── package.json
  ├── vite.config.ts
  ├── src/                  # Workspace UI (CodeMirror 6, markdown-it, themes, IPC client)
  └── src-tauri/            # Host Core (Rust: config, storage, atomic fs, dialogs)
      ├── Cargo.toml
      ├── tauri.conf.json
      └── src/
  ```
- **核心实体关系**：

```mermaid
erDiagram
    STORAGE_CONFIG ||--o{ MARKDOWN_DOCUMENT : "points to active folder"
    STORAGE_CONFIG ||--|| THEME_PRESET : "selects active (E02)"
    MARKDOWN_DOCUMENT ||--o{ EXPORT_ARTIFACT : "exports / references assets (E03)"
    EDITOR_WORKSPACE ||--|| MARKDOWN_DOCUMENT : "edits & previews"
```

## Contract index

| Contract | Status | Owning epic | Canonical path |
| :--- | :--- | :--- | :--- |
| **StorageConfig & Host IPC Commands** | Defined | `E01` | `tickets/epic-01/arch-epic-01/contract.md` |
| **SlashCommand & ThemePreset Tokens** | Planned | `E02` | `tickets/epic-02/arch-epic-02/contract.md` |
| **Portable Assets & Export Bridge** | Planned | `E03` | `tickets/epic-03/arch-epic-03/contract.md` |

## Capability map

| Epic | Capabilities | Module / Location | Governing Decisions & Conventions |
| :--- | :--- | :--- | :--- |
| **E01 — MacBook Pro 绿色单文件极简双栏编辑器** | `CAP-1`..`CAP-5` | `src/`（双栏编辑器、菜单栏）、`src-tauri/`（配置、路径校验、原子落盘） | `AD-1`..`AD-6`；配置文件、自动命名、IPC 错误、防抖约定 |
| **E02 — 写作效率与 Antigravity 视觉增强** | `CAP-6` | `src/`（`/` 面板、字数统计、同步滚动、CSS `--mc-*` 主题） | `AD-2`, `AD-3`, `AD-4`；CSS 变量前缀约定 |
| **E03 — Win10/11 跨平台与便携图片/导出扩展** | `CAP-1`, `CAP-3`, `CAP-7` | `src-tauri/`（Win `--no-bundle`、`assets/` 拷贝、PDF/HTML 导出桥接） | `AD-1`, `AD-2`, `AD-3`；相对资源路径约定 |

## Explicitly deferred decisions

| Deferred item | Owning epic | Trigger to revisit |
| :--- | :--- | :--- |
| **Host IPC 具体 Command 签名、错误码枚举与原子写回退细节** | `E01` | `E01` 架构详设（`arch-epic`）开始时 |
| **CodeMirror 6 具体扩展清单与防抖/脏状态精确状态机** | `E01` | `E01` 架构详设（`arch-epic`）开始时 |
| **`/` 快捷词表结构、Antigravity 具体色板与双栏行号同步滚动算法** | `E02` | `E02` 架构详设或 UX 设计启动时 |
| **Windows 10 极少数缺失 WebView2 时的离线友好提示方案** | `E03` | `E03` 跨平台适配详设时 |
| **图片粘贴去重命名规则与原生打印/PDF 导出参数** | `E03` | `E03` 架构详设时 |
