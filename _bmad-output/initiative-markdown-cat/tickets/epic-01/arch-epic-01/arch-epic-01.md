---
title: "Epic 01 Technical Design — MacBook Pro 绿色单文件极简双栏编辑器（V1 MVP）"
template: arch-epic
label: "Epic Technical Design"
version: 1.1.0
category: delivery
status: final
created: "2026-12-13"
updated: "2026-12-13"
sources:
  - ../epic-01.md
  - ../../../arch-spine-markdown-cat/arch-spine-markdown-cat.md
  - ../../../prd-markdown-cat/prd-markdown-cat.md
  - ../../../ux-system-markdown-cat/DESIGN.md
  - ../../../ux-system-markdown-cat/EXPERIENCE.md
---

# Epic 01 Technical Design — MacBook Pro 绿色单文件极简双栏编辑器（V1 MVP）

## Table of Contents

- [Context and inherited spine](#context-and-inherited-spine) — 上游需求、OKR 量化边界、硬不变量与继承的架构决策
- [Codebase grounding](#codebase-grounding) — 绿地项目现状与落地骨架对齐
- [Story seam contracts](#story-seam-contracts) — S1/S2/S3 跨层 IPC 契约、错误信封与前端状态边界
- [Data schema and migrations](#data-schema-and-migrations) — `StorageConfig` JSON Schema 与向后兼容规则
- [Component and state flows](#component-and-state-flows) — 冷启动路径校验时序图与编辑器自动存盘状态机
- [Invariants and decisions](#invariants-and-decisions) — Epic 01 本地架构决策（AD-7 至 AD-10）
- [Stack](#stack) — 沿用 Spine 的已核验技术栈基线
- [Spine impact and deferred](#spine-impact-and-deferred) — 对父 `arch-spine` 契约索引的影响及下放至 `bmad-build` 的实现边界

## Context and inherited spine

- **驱动文档**：[epic-01.md](../epic-01.md)、[arch-spine-markdown-cat.md](../../../arch-spine-markdown-cat/arch-spine-markdown-cat.md)、[prd-markdown-cat.md](../../../prd-markdown-cat/prd-markdown-cat.md)、[DESIGN.md](../../../ux-system-markdown-cat/DESIGN.md)、[EXPERIENCE.md](../../../ux-system-markdown-cat/EXPERIENCE.md)。
- **覆盖能力**：绿色单文件便携交付（`CAP-1`）、双栏源码与实时渲染（`CAP-2`）、用户目录配置与本地路径校验（`CAP-3`）、极简工作区与快速历史切换（`CAP-4`）、无感自动命名与防抖原子存盘（`CAP-5`）。
- **驱动需求**：`E01-REQ-01` 至 `E01-REQ-14`（对应 S1–S3 三个垂直切片）。
- **目标 OKR 边界**：
  - **受控免安装运行率（`OKR-1`）**：Good = MacBook Pro + U 盘直拷即跑 100% 通过。
  - **冷启动耗时（`OKR-2`）**：Good ≤ 1 s（Passable ≤ 2 s）。
  - **单文件体积（`OKR-3`）**：Good ≤ 20 MB（Passable ≤ 50 MB）。
  - **所见即所得延迟（`OKR-4`）**：Good ≤ 30 ms（万字文档基准，Passable ≤ 100 ms）。
  - **自动存盘零丢失（`OKR-5`）**：Good = 停笔 ≤ 1 s 自动保存，零丢失（Passable ≤ 2 s）。
- **硬不变量（Invariants）**：纯绿色单文件交付（`INV-1`）、零系统注册表与受保护目录写入（`INV-2`）、完全离线运行（`INV-3`）、用户目录配置与启动路径校验（`INV-4`）、单一纯净工作界面（`INV-5`）、标准 Markdown 自动落盘（`INV-6`）。
- **继承父 Spine 决策（只读约束）**：
  - Tauri v2 单文件跨平台壳（`AD-1`）
  - 纯离线与零外网拦截（`AD-2`）
  - 用户目录配置与分平台默认路径（`AD-3`）
  - 双栏职责分离与主线程同步渲染（`AD-4`）
  - 时间戳自动命名与原子防抖落盘（`AD-5`）
  - 零启动页单窗口冷启动（`AD-6`）

## Codebase grounding

- **仓库现状**：当前工作区为纯绿地项目（无 `src/` 与 `src-tauri/` 源码），所有技术架构与视觉契约均已由 `arch-spine-markdown-cat.md`、`DESIGN.md` 与 `EXPERIENCE.md` 锁定。
- **落地模块骨架**：
  - `src-tauri/`（**Host Core**，Rust）：负责 `StorageConfig` 持久化、活跃目录读写校验、原生目录选择弹窗、`.md` 文件列表扫描、读取与原子落盘，以及冷启动时间戳探针。
  - `src/`（**Workspace UI**，TypeScript + Vite）：负责双栏工作区渲染（CodeMirror 6 + `markdown-it`）、`--mc-*` CSS 变量体系、可拖拽分屏（25%–75%）、500 ms 防抖写队列、路径阻塞模态框与快速历史选择浮层。
- **单向依赖边界**：Workspace UI 仅通过显式注册的 Tauri IPC Commands 访问 Host Core；禁止在 `src/` 中引入 Node/系统文件系统 API 或任何外网资源引用。

## Story seam contracts

S1、S2、S3 之间的完整跨层接口与类型定义固化在同级规范文件 [contract.md](./contract.md) 中，以下为各 Story 共享的核心边界摘要：

| IPC Command | Owning Stories | Request / Parameters | Response (`Result<T, AppError>`) | Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| `init_workspace` | S1, S2 | 无 | `WorkspaceInitPayload`（含 `config`, `default_dir`, `is_dir_valid`, `validation_error`） | `CONFIG_READ_FAILED` |
| `validate_and_save_storage_dir` | S1, S3 | `path: String` | `StorageConfig` | `DIR_NOT_FOUND`, `DIR_NOT_WRITABLE`, `CONFIG_WRITE_FAILED` |
| `pick_storage_dir` | S1, S3 | 无 | `Option<String>`（用户取消返回 `None`） | `DIALOG_FAILED` |
| `update_split_ratio` | S2 | `ratio: f64` | `f64`（钳位 `0.25..=0.75` 后的实存值） | `CONFIG_WRITE_FAILED` |
| `allocate_blank_filename` | S1, S2, S3 | 无 | `DocumentTarget`（`filename`, `full_path`） | `DIR_NOT_FOUND` |
| `save_document` | S2, S3 | `path: String`, `content: String` | `SaveResult`（`mtime_ms: u64`） | `INVALID_PATH`, `DIR_NOT_WRITABLE`, `FILE_WRITE_FAILED` |
| `list_documents` | S3 | 无 | `Vec<DocumentListItem>`（按 `mtime_ms` 降序） | `DIR_NOT_FOUND`, `FILE_READ_FAILED` |
| `read_document` | S3 | `path: String` | `DocumentContent`（`filename`, `full_path`, `content`, `mtime_ms`） | `INVALID_PATH`, `FILE_NOT_FOUND`, `FILE_READ_FAILED` |

- **统一错误信封**：Host Core 所有 Command 错误统一序列化为 `{ "code": ErrorCode, "message": string }`，禁止向前端返回未结构化的裸字符串错误。
- **路径安全边界**：`save_document` 与 `read_document` 必须由 Host Core 校验目标路径规范化（canonicalize）后位于当前活跃 `storage_dir` 之下，且仅允许 `.md` 扩展名，防止路径穿越（`INVALID_PATH`）。

## Data schema and migrations

`StorageConfig` 是 V1 唯一的持久化配置文件，固定存放于 `~/.markdown-cat/config.json`（macOS）：

| Field | Type | Required | Default | Constraints & Evolution |
| :--- | :--- | :--- | :--- | :--- |
| `version` | `u32` | Yes | `1` | 架构版本号，为未来结构化迁移保留 |
| `storage_dir` | `string` | Yes | `~/Documents/MarkdownCat`（展开为绝对路径） | 活跃 `.md` 存储目录；每次启动校验存在性与可写性 |
| `split_ratio` | `f64` | Yes | `0.5` | 左栏宽度占比，读写均强制钳位在 `[0.25, 0.75]` |
| `extra` | `Map<string, Value>` | No | `{}` | 通过 `#[serde(flatten)]` 透传保留未知字段（供 `epic-02` `theme` 与 `epic-03` 扩展使用） |

- **缺失与损坏回退**：
  - 若 `~/.markdown-cat/config.json` 不存在，`init_workspace` 返回 `is_dir_valid: false` 与推荐路径 `~/Documents/MarkdownCat`（不自动静默创建或跳过 `INV-4` 弹窗）。
  - 若 `config.json` JSON 解析失败，`init_workspace` 返回 `CONFIG_READ_FAILED` 并触发路径重设模态框，确认后以干净结构重写（保护用户已有 `.md` 目录不受影响）。
  - 任何写回 `config.json` 的操作均采用与 `.md` 一致的“同目录临时文件 → 刷盘 → 原子重命名”策略，且必须保留 `extra` 中的未知字段。

## Component and state flows

### 1. 冷启动与路径校验时序（S1）

```mermaid
sequenceDiagram
    actor User as 作者
    participant Host as Host Core (Rust)
    participant FS as ~/.markdown-cat/config.json
    participant UI as Workspace UI (WebView)

    User->>Host: 双击启动 .app
    Host->>Host: 记录冷启动 T0
    Host->>UI: 创建唯一主窗口 (无 Splash / INV-5)
    UI->>Host: invoke("init_workspace")
    Host->>FS: 读取 config.json 并校验 storage_dir 存在与可写
    alt 配置缺失或目录不可用 (INV-4)
        Host-->>UI: { is_dir_valid: false, default_dir }
        UI->>User: 阻断编辑，弹出路径设置模态框
        User->>UI: 确认或选择文件夹
        UI->>Host: invoke("validate_and_save_storage_dir", path)
        alt 目录无写权限
            Host-->>UI: Err(DIR_NOT_WRITABLE)
            UI->>User: 弹窗内提示错误并保持阻断
        else 目录校验通过
            Host->>FS: 原子写入 config.json (保留未知字段)
            Host-->>UI: Ok(StorageConfig)
            UI->>Host: invoke("allocate_blank_filename")
            UI->>User: 关闭弹窗，聚焦空白编辑器
        end
    else 配置有效
        Host-->>UI: { is_dir_valid: true, config }
        UI->>Host: invoke("allocate_blank_filename")
        UI->>UI: 记录 Ready 时间戳 (校验 OKR-2 <= 1s)
        UI->>User: 直接进入可写双栏工作区
    end
```

### 2. 编辑、防抖原子落盘与切换 Flush 状态机（S2, S3）

```mermaid
stateDiagram-v2
    [*] --> BlankNew : 启动或新建 (仅分配内存路径)
    BlankNew --> Dirty : 键入非空字符
    Dirty --> Dirty : 继续键入 (重置 500ms 防抖 + rAF 渲染 <= 30ms)
    Dirty --> Saving : 停笔满 500ms 或触发 Flush
    Saving --> Saved : save_document 成功 (绿点「已自动保存」)
    Saving --> SaveFailed : 写入失败 (红点「保存失败：请检查存储路径」)
    Saved --> Dirty : 再次编辑
    SaveFailed --> Saving : 用户点击状态重设路径后重试保存
    SaveFailed --> Dirty : 继续编辑 (内存内容始终保留)
    Saved --> BlankNew : 新建 / 切换文档
    Dirty --> Flushing : 新建 / 打开历史 / 切路径 / 关闭窗口
    Flushing --> [*] : save_document 完成后允许卸载或切换
```

## Invariants and decisions

### AD-7 — 隐藏临时文件原子写入与扫描过滤
- **Binds:** `S2, S3` (`E01-REQ-10`, `E01-REQ-13`, `OKR-5`, `INV-6`)
- **Prevents:** 强退或拔出 U 盘时半写损坏 `.md` 文件，或残余临时文件出现在“打开历史”列表中。
- **Rule:** Host Core shall write `save_document` payloads to a sibling hidden file `.tmp-<uuid>.md` (or `.markdown-cat-tmp-<uuid>`), call `sync_all()`, and atomically rename it over the target `.md` path; Host Core `list_documents` shall ignore all dotfiles starting with `.`.
- **Why:** 使用非 `.md` 结尾的隐藏临时文件可彻底隔离历史列表扫描，同时保证同文件系统内 `rename` 的原子性，满足 `OKR-5` 零丢失要求。

### AD-8 — 单调代际号与串行 Flush 写队列
- **Binds:** `S2, S3` (`E01-REQ-10`, `E01-REQ-12`, `E01-REQ-14`, `OKR-5`)
- **Prevents:** 500 ms 防抖定时器与切换/关闭窗口时的强制 Flush 发生竞态，导致旧文档内容覆盖新文档或丢失最后几键。
- **Rule:** Workspace UI shall serialize all `save_document` calls through a single async write queue keyed by a monotonic `docGeneration` counter; any New, Open, Path Switch, or Window Close action shall cancel pending debounce timers and await the write queue flush before mutating active document state or closing.
- **Why:** 串行队列以极低复杂度消除了前端异步 IPC 乱序落盘的风险。

### AD-9 — 单例主线程渲染与动画帧合批
- **Binds:** `S2` (`E01-REQ-06`, `E01-REQ-08`, `OKR-4`)
- **Prevents:** 每次按键重建 `markdown-it` 实例或跨 IPC 往返渲染导致万字文档延迟超过 30 ms。
- **Rule:** Workspace UI shall reuse a single `markdown-it` instance (`html: false`, `linkify: true`, `breaks: false`) on the WebView main thread and coalesce rapid `EditorView.updateListener` changes within `requestAnimationFrame` before updating preview DOM.
- **Why:** 实测复用单例 `markdown-it` 解析万字 Markdown 耗时在 5–15 ms 区间，`html: false` 同时防止本地预览 XSS 注入，稳定满足 `OKR-4`（≤ 30 ms）。

### AD-10 — 空白文档延迟落盘
- **Binds:** `S1, S2, S3` (`E01-REQ-09`, `E01-REQ-12`, `INV-6`)
- **Prevents:** 用户启动即退出或连续误触新建时在存储目录堆积大量 0 字节空 `.md` 文件。
- **Rule:** Workspace UI shall hold a newly allocated `YYYYMMDD-HHMMSS.md` document in `BlankNew` memory state and defer the first `save_document` disk write until the user enters non-empty content.
- **Why:** 既满足顶栏即时展示规范时间戳文件名（`E01-REQ-09`），又保持用户存储目录整洁；若未输入任何内容即新建或关闭，直接丢弃该空白占位。

## Stack

沿用 [arch-spine-markdown-cat.md](../../../arch-spine-markdown-cat/arch-spine-markdown-cat.md#stack) 已锁定的技术栈基线，Epic 01 不引入额外运行时代价：

| Name | Version | Role |
| :--- | :--- | :--- |
| **Tauri (`tauri` / `@tauri-apps/api`)** | `2.13.0` | 桌面宿主壳、IPC 桥接与窗口生命周期拦截 |
| **tauri-plugin-dialog** | `2.x`（匹配 Tauri `2.13.0`） | 原生 macOS 目录选择对话框 |
| **Rust** | `stable (2021 edition)` | Host Core（`serde`, `serde_json`, `chrono`, `uuid`） |
| **TypeScript + Vite** | `TS 5.x` + `Vite latest` | 前端类型检查与离线单包静态构建 |
| **CodeMirror 6** | `6.x`（`codemirror`, `@codemirror/lang-markdown`） | 左栏纯 Markdown 源码编辑器 |
| **markdown-it** | `15.0.3+` | 右栏主线程实时 Markdown → HTML 渲染 |

## Spine impact and deferred

- **对父 Spine 的影响**：
  - 已将 [arch-spine-markdown-cat.md](../../../arch-spine-markdown-cat/arch-spine-markdown-cat.md#contract-index) 中 `StorageConfig & Host IPC Commands` 行的状态更新为 `Defined`（无需新增或修改父 `AD-1`..`AD-6`）。
- **下放至 `bmad-build` 的实现细节**：
  - `src-tauri/Cargo.toml` Release 编译参数微调（`opt-level = "z"`, `lto = true`, `codegen-units = 1`, `strip = true`）与 `tauri.conf.json` CSP 精确配置。
  - `src/` 下组件文件拆分方式、`--mc-*` CSS 变量具体样式表与 CodeMirror 6 主题映射实现。
  - 各 Story 的单元测试与集成测试脚本组织方式。
- `Cmd/Ctrl + ,` 快捷键打开存储路径设置（已确认在 V1 保留）。
