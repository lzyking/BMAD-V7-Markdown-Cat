---
title: "Epic 03: Win10/11 跨平台与便携图片/导出扩展（V2）— Epic PRD"
template: prd-epic
status: final
created: "2026-12-14"
updated: "2026-12-14"
sources:
  - ../../../prd-markdown-cat/prd-markdown-cat.md
  - ../epic-03.md
  - ../../../arch-spine-markdown-cat/arch-spine-markdown-cat.md
  - ../../../ux-system-markdown-cat/EXPERIENCE.md
---

# Epic 03: Win10/11 跨平台与便携图片/导出扩展（V2）— Epic PRD

## Table of Contents
- [Context](#context)
- [Invariants](#invariants)
- [Journeys and flows](#journeys-and-flows)
- [Requirements](#requirements)
- [Rules, edge cases and failure modes](#rules-edge-cases-and-failure-modes)
- [Instrumentation](#instrumentation)
- [Seams](#seams)
- [Changes to the parent](#changes-to-the-parent)
- [Chunky story slice map](#chunky-story-slice-map)
- [Open questions](#open-questions)

## Context
- **Parent PRD**: [prd-markdown-cat.md](../../../prd-markdown-cat/prd-markdown-cat.md#epic-map) (`E03`)
- **Epic Objective**: 在受控 Windows 10/11 与 MacBook Pro 上提供纯绿色单文件离线运行体验（含 Windows 默认路径推荐），并补齐同级 `assets/` 便携图片插入与自包含 PDF/HTML 导出能力。
- **Owned Capabilities**: `CAP-1`（纯绿色单文件免安装与完全离线运行）、`CAP-3`（用户目录路径配置、默认推荐与缺失重设）、`CAP-7`（便携图片插入与 PDF/HTML 导出）。
- **Target OKR Bands**:
  - 受控免安装运行率（`OKR-1 -> Excellent`）：MacBook Pro 与 Win10/11 均 100% 免安装运行。
  - 单文件体积（`OKR-3 -> Good`）：≤ 20 MB。
- **Binding Invariants**: 纯绿色单文件交付（`INV-1`）、零系统注册表与受保护目录写入（`INV-2`）、完全离线运行（`INV-3`）、用户目录配置与启动路径校验（`INV-4`）、标准 Markdown 自动落盘（`INV-6`）。
- **Out of Scope**: 捆绑 150 MB+ WebView2 固定运行时、图片云端上传、批量多文档导出、自定义复杂打印页眉页脚。

## Invariants
<!-- settled out: all binding invariants are inherited from parent PRD INV-1..INV-4, INV-6 -->

## Journeys and flows
```mermaid
flowchart LR
    A["受控 Win10/11 双击单文件 .exe"] --> B{"存储路径有效?"}
    B -- "首次/失效" --> C["路径弹窗预填 %USERPROFILE%\\Documents\\MarkdownCat (E03-UJ-1)"]
    B -- "有效" --> D["进入双栏工作区"]
    C --> D
    D --> E["拖拽 / 粘贴 / '/' 插入图片 (E03-UJ-2)"]
    E --> F["校验格式与大小 → 拷贝至 ./assets/ → 插入相对路径 & 右栏渲染"]
    D --> G["顶栏「导出」→ 选择 HTML 或 PDF (E03-UJ-3)"]
    G -- "HTML" --> H["./assets/ 转 Base64 内联 → 单文件 .html"]
    G -- "PDF" --> I["强制浅色纸面样式 → 导出 .pdf"]
```

- **E03-UJ-1 — 受控 Win10/11 绿色启动与默认路径初始化**：作者在无管理员权限的 Windows 10/11 上双击单文件 `.exe`，应用不写注册表直接启动；首次运行或原路径失效时，路径弹窗预填默认推荐路径 `%USERPROFILE%\Documents\MarkdownCat`（支持一键确认或换选），随后直接进入双栏空白新文档（`E03-REQ-01`, `E03-REQ-02`, `E03-REQ-03`）。
- **E03-UJ-2 — 便携图片插入与相对路径预览**：作者在编辑区通过拖拽图片文件、剪贴板粘贴或输入 `/` 选择「插入图片」触发插图；系统校验图片格式与大小后，将其拷贝至当前 `.md` 同级 `assets/` 目录，在左栏插入 `./assets/<filename>`，右栏立即正常渲染；若遇到同名文件、不支持格式或超大图片，界面给出明确提示（`E03-REQ-04`, `E03-REQ-05`, `E03-REQ-06`, `E03-REQ-07`, `E03-REQ-08`）。
- **E03-UJ-3 — 顶栏导出自包含 HTML 与浅色纸面 PDF**：作者点击顶栏「导出」按钮并选择导出格式；选择 HTML 时，系统将文档内容与 `./assets/` 引用图片内联编码为单文件 `.html`；选择 PDF 时，即使当前处于深色主题，系统仍强制应用浅色纸面排版样式生成 `.pdf`（`E03-REQ-09`, `E03-REQ-10`, `E03-REQ-11`, `E03-REQ-12`）。

## Requirements
- **E03-REQ-01 — Windows portable execution:** On Windows 10 and Windows 11, the Host shall execute as a single portable executable without admin privileges or Registry writes.
- **E03-REQ-02 — Windows default storage recommendation:** WHEN StorageConfig is missing or invalid on Windows, the Host shall recommend `%USERPROFILE%\Documents\MarkdownCat` in the path dialog.
- **E03-REQ-03 — Missing WebView2 offline notice:** IF Windows 10 lacks WebView2 Runtime at startup, THEN the Host shall display an offline error notice without outbound requests.
- **E03-REQ-04 — Multi-entry image insertion:** WHEN an author drops an image, pastes clipboard image data, or picks the `/` image command, the EditorWorkspace shall trigger image insertion.
- **E03-REQ-05 — Image format and size validation:** WHEN an author inserts an image, the Host shall accept PNG, JPG, JPEG, WebP, GIF, or SVG files up to 10 MB.
- **E03-REQ-06 — Invalid image rejection notice:** IF an inserted image uses an unsupported format or exceeds 10 MB, THEN the EditorWorkspace shall reject insertion and display a notice.
- **E03-REQ-07 — Sibling assets copy and preview:** WHEN a valid image is inserted, the Host shall copy it to sibling `assets/`, insert `./assets/<filename>`, and render it in preview.
- **E03-REQ-08 — Duplicate image auto-rename:** IF `./assets/<filename>` already exists during insertion, THEN the Host shall append a numeric suffix, keep both files, and display a notice.
- **E03-REQ-09 — Top-bar export trigger:** WHEN an author selects HTML or PDF from the top-bar export menu, the Host shall open a native save dialog with the document filename.
- **E03-REQ-10 — Self-contained HTML export:** WHEN exporting HTML, the Host shall inline referenced `./assets/` images into one self-contained `.html` file without external network links.
- **E03-REQ-11 — Light-paper PDF export:** WHEN exporting PDF under any ThemePreset, the EditorWorkspace shall apply a light-paper print stylesheet before generating the `.pdf` file.
- **E03-REQ-12 — Missing asset warning on export:** IF a referenced `./assets/` image file is missing during export, THEN the Host shall warn the author and allow export completion.
- **E03-REQ-13 (OKR-1) — Cross-platform portable verification:** At every release, the maintainer shall verify 100% installer-free launch on restricted MacBook Pro and Windows 10/11 machines.
- **E03-REQ-14 (OKR-3) — Portable binary size bound:** At every build, the release pipeline shall verify that the single portable executable size is at most 20 MB.

## Rules, edge cases and failure modes
| Case | System behavior | Enforcing REQ |
| :--- | :--- | :--- |
| Windows 首次启动或配置路径失效 | 路径弹窗预填 `%USERPROFILE%\Documents\MarkdownCat` | `E03-REQ-02` |
| 受控 Win10 缺失 WebView2 Runtime | 弹出离线友好错误提示并退出，不发网络请求 | `E03-REQ-03` |
| 不支持的图片格式（非 PNG/JPG/JPEG/WebP/GIF/SVG） | 拒绝拷贝与插入，提示支持格式清单 | `E03-REQ-06` |
| 单张图片超过 10 MB | 拒绝拷贝与插入，提示体积上限 10 MB | `E03-REQ-06` |
| `./assets/` 存在同名图片 | 自动追加序号（如 `img-1.png`）保留两份并提示已重命名 | `E03-REQ-08` |
| 导出时 `./assets/` 中某图片文件缺失 | 弹出警告提示缺失文件，仍允许继续完成导出 | `E03-REQ-12` |
| 深色主题下导出 PDF | 强制切换至浅色白底黑字纸面样式打印，不影响界面当前主题 | `E03-REQ-11` |

## Instrumentation
- **OKR-1（受控免安装运行率）**：每次发版在受控 MacBook Pro 与 Windows 10/11 实机执行双击冷启动与零注册表检查，记录通过率（目标 100%，`E03-REQ-13`）。
- **OKR-3（单文件体积）**：每次 `tauri build --no-bundle` 构建后由 CI/脚本检查产物 `.exe` / `.app` 磁盘体积，断言 `≤ 20 MB`（`E03-REQ-14`）。

## Seams
| External boundary | Offered / Needed | Owner | Unavailable fallback |
| :--- | :--- | :--- | :--- |
| 本地文件系统（`./assets/` 与导出目录） | 读写图片资源与导出 `.html` / `.pdf` 文件 | Host (`src-tauri`) | 返回结构化错误提示，保留内存编辑内容 |
| Windows WebView2 Evergreen & 原生打印桥接 | 承载渲染视图与 PDF 打印输出 | OS / Tauri 2 | Win10 缺失 WebView2 时展示离线提示（`E03-REQ-03`） |

## Product specifics
<!-- settled out: consumer desktop utility specifics are governed by parent PRD -->

## Changes to the parent
None — 父级 [prd-markdown-cat.md](../../../prd-markdown-cat/prd-markdown-cat.md) 与 [arch-spine-markdown-cat.md](../../../arch-spine-markdown-cat/arch-spine-markdown-cat.md) 中的 `OKR-1`、`OKR-3`、`INV-1..4`、`INV-6` 及 `Portable Assets & Export Bridge` 契约索引已完全覆盖本 Epic。

## Chunky story slice map
- **Story 1 — Win10/11 绿色单文件适配与默认路径初始化（`E03-UJ-1`）**：实现 Windows `--no-bundle` 单文件构建、零注册表与 `%USERPROFILE%\Documents\MarkdownCat` 默认路径推荐、WebView2 缺失离线提示及跨平台体积/启动验证。
- **Story 2 — 便携图片插入与 `./assets/` 本地预览（`E03-UJ-2`）**：实现拖拽、剪贴板粘贴与 `/` 命令三种插图入口，完成格式/10 MB 校验、同名自动追加序号重命名提示、拷贝至同级 `assets/` 与右栏安全离线渲染。
- **Story 3 — 顶栏自包含 HTML 与浅色纸面 PDF 导出（`E03-UJ-3`）**：实现顶栏「导出」菜单与原生另存为对话框，支持 `./assets/` Base64 内联单文件 HTML 导出、任意主题下强制浅色纸面 PDF 导出，以及缺失图片警告放行。

| Item | Owning Story |
| :--- | :--- |
| `E03-REQ-01`, `E03-REQ-02`, `E03-REQ-03`, `E03-REQ-13 (OKR-1)`, `E03-REQ-14 (OKR-3)` | Story 1 |
| `E03-REQ-04`, `E03-REQ-05`, `E03-REQ-06`, `E03-REQ-07`, `E03-REQ-08` | Story 2 |
| `E03-REQ-09`, `E03-REQ-10`, `E03-REQ-11`, `E03-REQ-12` | Story 3 |
| `INV-1`, `INV-2`, `INV-3`, `INV-4` | Story 1 (enforced across Stories 1–3) |
| `INV-6` | Story 2 (persisted `./assets/` links in `.md`) |

## Open questions
- **E03-OQ-1 — 严格离线 CSP 下 `./assets/` 预览协议与 PDF/HTML 导出桥接实现**（Owner: Winston `bmad-agent-architect`，需在 `arch-epic-03` 阶段拍板，影响 `E03-REQ-07`, `E03-REQ-10`, `E03-REQ-11`）。
