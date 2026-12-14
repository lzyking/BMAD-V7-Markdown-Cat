---
type: epic
title: "Win10/11 跨平台与便携图片/导出扩展（V2）"
parent: initiative-markdown-cat
covers:
  - CAP-1
  - CAP-3
  - CAP-7
okrs:
  - OKR-1
  - OKR-3
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-4
  - INV-6
sources:
  - _bmad-output/initiative-markdown-cat/initiative-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/prd-markdown-cat/prd-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/prd-epic-03/prd-epic-03.md
companions:
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/arch-epic-03.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/contract.md
after:
  - epic-01
refined: true
risk: medium
---

# Win10/11 跨平台与便携图片/导出扩展（V2）

## Description

适配受控 Windows 10/11 的单文件绿色版（含 Windows 默认路径推荐），并补齐便携图片插入（自动拷贝至同级 `assets/`）与 PDF/HTML 导出能力。

## Outcome

Authors on restricted Windows 10/11 or MacBook Pro machines run the portable executable without admin rights, insert images stored in `./assets/`, and export self-contained PDF or HTML files.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | 受控免安装运行率 | 无开源单文件工具 | MacBook Pro 无管理员权限 100% 运行 | MacBook Pro + U 盘直拷即跑 100% 通过 | MacBook Pro 与 Win10/11 均 100% 免安装运行 | 实机双击启动测试（每次发版） | S1 |
| OKR-3 | 单文件体积 | N/A | ≤ 50 MB | ≤ 20 MB | ≤ 10 MB | 构建产物大小检查（每次构建） | S1 |

## Invariants

- **INV-1 — 纯绿色单文件交付：** The application shall execute as a single portable executable without an installer or administrator privileges.
- **INV-2 — 零系统注册表与受保护目录写入：** The application shall not write to the Windows Registry or OS-protected system directories.
- **INV-3 — 完全离线运行：** The application shall operate offline without initiating outbound network requests.
- **INV-4 — 用户目录配置与启动路径校验：** IF the active storage folder is missing at startup, THEN the application shall prompt for a new folder and save it.
- **INV-6 — 标准 Markdown 自动落盘：** The application shall automatically save created documents as standard `.md` files in the active storage folder.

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

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | Win10/11 绿色单文件适配与默认路径初始化 | `E03-REQ-01`, `E03-REQ-02`, `E03-REQ-03`, `E03-REQ-13`, `E03-REQ-14` | `INV-1`, `INV-2`, `INV-3`, `INV-4` | `OKR-1`, `OKR-3` |
| **S2** | 便携图片插入与 `./assets/` 本地预览 | `E03-REQ-04`, `E03-REQ-05`, `E03-REQ-06`, `E03-REQ-07`, `E03-REQ-08` | `INV-3`, `INV-6` | — |
| **S3** | 顶栏自包含 HTML 与浅色纸面 PDF 导出 | `E03-REQ-09`, `E03-REQ-10`, `E03-REQ-11`, `E03-REQ-12` | `INV-3` | — |

## Done when

- Windows 10/11 `--no-bundle` single `.exe` runs offline with zero registry writes (`OKR-1`, `INV-1`, `INV-2`, `INV-3`) and ≤ 20 MB size (`OKR-3`).
- Inserted images copy into sibling `assets/` with `./assets/<filename>` links and render in the preview pane.
- PDF and self-contained HTML exports generate valid output files without external network dependencies.

## Boundaries

- Non-goal: Bundling 150 MB+ WebView2 Fixed Runtime or uploading images to cloud storage.
- Touch point: `%USERPROFILE%\.markdown-cat\config.json` and `./assets/` — extends `epic-01` `StorageConfig`.

## References

- parent — _bmad-output/initiative-markdown-cat/initiative-markdown-cat.md, section Capabilities
- prd — _bmad-output/initiative-markdown-cat/prd-markdown-cat/prd-markdown-cat.md, section Epic map
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md#key-flows
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Capability map
