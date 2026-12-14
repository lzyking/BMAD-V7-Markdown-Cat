---
epic: epic-03
date: '2026-12-14'
verdict: accepted-with-open-items
criteria: declared
headless: false
---

# Epic 03 回顾与验收报告（Win10/11 跨平台与便携图片/导出扩展 V2）

## Epic summary

- **目标 Epic**：`epic-03`（[epic-03.md](./epic-03.md)）
- **Ticket 状态（基于 `tickets.py status epic-03` 与收尾确认）**：
  - `3.1` — Win10/11 绿色单文件适配与默认路径初始化：`status: built -> done`, `risk: medium`
  - `3.2` — 便携图片插入与 `./assets/` 本地预览：`status: built -> done`, `risk: medium`
  - `3.3` — 顶栏自包含 HTML 与浅色纸面 PDF 导出：`status: built -> done`, `risk: medium`
  - `pending_tickets`：空（全部 3 个 Story 均已完成实现、自动化测试与桌面端实机点验）。
- **Plan Diff Ranges（由 `git_evidence.py` 基于各 Plan `baseline_revision` 推导）**：
  - `3.1`：`d44673ee20e177d5dd6eeb5948618fc59c8c3a43..c3a65c65d9158450daccb735fd2e0d448e043974`（1 commit：`c3a65c6`）
  - `3.2`：`c3a65c65d9158450daccb735fd2e0d448e043974..4d3267c758756dbe9b7191c5d0804ce309649060`（1 commit：`4d3267c`）
  - `3.3`：`4d3267c758756dbe9b7191c5d0804ce309649060..3ffc3f3973e750652760df71d6d7abeeb0e0f2d8`（5 commits：`d3909d5`, `c7a8e1b`, `b922a87`, `20ceee7`, `3ffc3f3`）
  - 全量范围：`d44673ee20e177d5dd6eeb5948618fc59c8c3a43..3ffc3f3973e750652760df71d6d7abeeb0e0f2d8`（7 commits，0 merges）
- **`tickets.py trace epic-03` 摘要**：
  - `clean: true`, `refined: true`
  - 需求覆盖：`E03-REQ-01` ~ `E03-REQ-14` 共 14 项全部覆盖，无 `uncovered_ids` / `dangling_covers` / `covers_drift`
  - OKR 映射：`OKR-1`（`E03-REQ-13` -> `3.1`）与 `OKR-3`（`E03-REQ-14` -> `3.1`）全部映射
  - Invariant 声明：`INV-1`, `INV-2`, `INV-3`, `INV-4`, `INV-6` 全部声明并关联到对应 Story
  - Plan 链接：3 个 Story 均已关联对应 `-plan.md`
- **证据清单（Evidence Inventory）**：
  - **已读取**：[epic-03.md](./epic-03.md)、3 份 Story 与 Plan 文件、架构设计（[arch-epic-03.md](./arch-epic-03/arch-epic-03.md)、[contract.md](./arch-epic-03/contract.md)）、[epic-02-retrospective.md](../epic-02/epic-02-retrospective.md)、`git_evidence.py` 输出、以及 3 个 Story 的测试、构建与 macOS 桌面实机点验结果。
  - **受限环境 / 范围说明**：
    - Windows 10/11 原生运行（`E03-REQ-01`、`E03-REQ-03`、`E03-REQ-13`）与无打印面板直接导出 PDF（`export_webview_to_pdf` 在 `#[cfg(not(target_os = "macos"))]` 分支当前回退提示使用「打印」另存为 PDF）未在真实 Windows 10/11 实机上点验，需依赖 `.github/workflows/portable-build.yml` CI（`windows-latest`）或 Windows 实机验证。

## Findings

### 1. Aggregate Views（聚合视图）

- **Architecture delta（架构演进）**：
  - 后端新增 [assets.rs](../../../../src-tauri/src/assets.rs)（图片导入、魔数/SVG 白名单清洗、规范路径沙箱、Base64 编码、HTML 白名单清洗内联）、[windows_guard.rs](../../../../src-tauri/src/windows_guard.rs)（Windows WebView2 只读检测与离线提示框）与 [pdf_export.rs](../../../../src-tauri/src/pdf_export.rs)（macOS `NSPrintOperation` 模态直接导出分页 PDF）；保持零重型第三方依赖，macOS 单文件 Release 体积仅 **2.67 MB**（`2,800,544 bytes` <= 20 MB 红线）。
  - 前端新增 [toast.ts](../../../../src/components/toast.ts) 与 [export-popover.ts](../../../../src/components/export-popover.ts)，在 [markdown-preview.ts](../../../../src/preview/markdown-preview.ts) 中分别隔离了实时预览（`asset://` + `html: false`）、HTML 导出（`html: true` 交 Rust 白名单清洗）与 PDF 导出（`html: false` + 预检/离线占位渲染）。
- **God-class / size growth（文件膨胀）**：
  - [src/main.ts](../../../../src/main.ts) 从 Epic 02 结束时的 934 行继续增长至 **1,542 行**；[src-tauri/src/assets.rs](../../../../src-tauri/src/assets.rs) 单文件达到 **1,696 行**（包含图片导入与 HTML 导出清洗及全部单元测试）；[src-tauri/src/config.rs](../../../../src-tauri/src/config.rs) 为 **1,375 行**。**处置：defer**（建议后续版本将 `src/main.ts` 的导出/图片导入/弹窗编排拆分，并将 `assets.rs` 拆分为 `assets.rs` 与 `html_export.rs`）。
- **Duplication map（重复逻辑）**：
  - [src/components/theme-popover.ts](../../../../src/components/theme-popover.ts) 与 [src/components/export-popover.ts](../../../../src/components/export-popover.ts) 共用相似的浮动菜单键盘导航与点击外部关闭逻辑；[src-tauri/src/commands.rs](../../../../src-tauri/src/commands.rs) 中 `sanitize_export_html_filename` 与 `sanitize_export_pdf_filename` 结构相似。**处置：accept as-is**（仅两处，保持清晰可读）。
- **Spec-to-implementation reconciliation（规格与实现一致性）**：
  - 在 Story 3.3 实机点验过程中，基于真实用户体验补充了 4 项关键打磨并已闭环：
    1. 补充 `core:webview:allow-print` 权限（修复 macOS Tauri v2 下 `window.print()` 被 ACL 静默拦截）；
    2. 临时同步 `document.title` 为文档 stem（使系统 Save as PDF 默认文件名与 HTML 一致）；
    3. 顶栏将独立的 `打印` 按钮与 `导出 ▾` 菜单分离，并加入 Word 风格页边距（`@page { margin: 18mm 18mm; }` + AppKit `18pt`）；
    4. 实现 macOS `export_pdf` 原生直出分页 PDF（通过 `NSPrintOperation` `runOperationModalForWindow` + 显式 `paperSize` 视图边界，完全跳过系统打印面板并避免主线程阻塞或无限分页）。
  - **跨平台差距（Open Item）**：Windows 端 `export_webview_to_pdf` 目前在非 macOS 平台返回降级提示（引导使用顶栏独立「打印」另存为 PDF），尚未接入 WebView2 `ICoreWebView2_7::PrintToPdf` 原生直出。

## Behavior verification

- **自动化测试与构建（2026-12-14，最终提交 `3ffc3f3` 后）**：
  - `cargo test --manifest-path src-tauri/Cargo.toml`：**32 passed, 0 failed**。
  - `npm test`（Vitest + `jsdom`）：**38 passed, 0 failed**。
  - `npm run build:portable`（`tsc --noEmit && vite build && tauri build --no-bundle`）：**通过**，`src-tauri/target/release/markdown-cat` = **2,800,544 bytes（2.67 MB）**，满足 `OKR-3`（≤ 20 MB，达到 Excellent ≤ 10 MB 档位）。
- **桌面端实机点验（macOS）**：
  - 便携单文件冷启动正常（`cold_start_ms=594~862`）；
  - 图片插入、`./assets/` 预览、导出自包含 HTML、导出分页 PDF（含覆盖同名文件，跳过打印面板直接生成可打开的留白分页 PDF）及独立「打印」按钮均已实机验证通过。

## Previous-retro follow-through

来自 [epic-02-retrospective.md](../epic-02/epic-02-retrospective.md)：
- `src/main.ts` 拆分与 `config.rs` 拆分延后项在 Epic 03 期间继续延后（纳入下期技术债清单）。
- Epic 03 在 Story 拆分阶段执行了 3 轮 `bmad-advanced-elicitation`（见 [elicitation-epic-03-stories.md](../../elicitation-epic-03-stories/elicitation-epic-03-stories.md)），提前锁定了 SVG XSS、符号链接、`%2e%2e` 路径穿越与并发重名覆盖等高风险边界。

## Action items

| ID | 类型 | 内容与来源 | Owner | 状态 |
| --- | --- | --- | --- | --- |
| AI-E3-01 | Platform Parity | 在 Windows 10/11 实机或 CI `windows-latest` 上验证 `Markdown Cat.exe` 免安装启动与 WebView2 缺失提示，并按需为 `#[cfg(target_os = "windows")]` 补齐 `WebView2 PrintToPdf` 直接导出 PDF 支持（[pdf_export.rs](../../../../src-tauri/src/pdf_export.rs)） | Dev | open |
| AI-E3-02 | Tech Debt | 在后续版本中拆分 [src/main.ts](../../../../src/main.ts)（1,542 行）与 [src-tauri/src/assets.rs](../../../../src-tauri/src/assets.rs)（1,696 行）、[src-tauri/src/config.rs](../../../../src-tauri/src/config.rs)（1,375 行） | Architect / Dev | open |

## Acceptance decision

- **Verdict**：`accepted-with-open-items`
- **理由**：Epic 03 全部 14 项需求（`E03-REQ-01..14`）、5 项不变量与 `OKR-3`（**2.67 MB** ≤ 20 MB）均已实现并通过全部 Rust/Vitest 自动化测试及 macOS 桌面端实机点验；仅保留 Windows 实机验证及 Windows 端原生 `PrintToPdf` 对齐作为后续开放项（`AI-E3-01`）。
