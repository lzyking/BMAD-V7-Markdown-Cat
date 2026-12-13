---
type: initiative
title: "Markdown Cat"
okrs:
  - OKR-1
  - OKR-2
  - OKR-3
  - OKR-4
  - OKR-5
sources:
  - _bmad-output/initiative-markdown-cat/prd-markdown-cat/prd-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/ux-system-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
companions:
  - _bmad-output/initiative-markdown-cat/prd-markdown-cat/prd-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/ux-system-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/mockups/obsidian-workspace.html
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
risk: medium
---

# Markdown Cat

## Description

Markdown Cat delivers an open-source, zero-install, offline dual-pane Markdown editor that runs directly from a portable executable on IT-restricted MacBook Pro (V1) and Windows 10/11 (V2) machines. Adopted from the finalized PRD, System UX Design (`DESIGN.md`, `EXPERIENCE.md`), and Architecture Spine (`AD-1`–`AD-6`).

## Outcome

Authors on restricted corporate laptops without admin rights write, preview, and auto-save standard `.md` files immediately at launch in ≤ 1 s cold start with ≤ 20 MB single-file footprint.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Children |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | 受控免安装运行率 | 无开源单文件工具 | MacBook Pro 无管理员权限 100% 运行 | MacBook Pro + U 盘直拷即跑 100% 通过 | MacBook Pro 与 Win10/11 均 100% 免安装运行 | 实机双击启动测试（每次发版） | E01, E03 |
| OKR-2 | 冷启动耗时 | N/A | ≤ 2 s | ≤ 1 s | ≤ 0.5 s | 实机冷启动计时（每次发版） | E01 |
| OKR-3 | 单文件体积 | N/A | ≤ 50 MB | ≤ 20 MB | ≤ 10 MB | 构建产物大小检查（每次构建） | E01, E03 |
| OKR-4 | 所见即所得延迟 | N/A | ≤ 100 ms | ≤ 30 ms | ≤ 16 ms | 万字文档连续键入基准测试 | E01, E02 |
| OKR-5 | 自动存盘零丢失 | N/A | 停笔 ≤ 2 s 自动保存 `.md` | 停笔 ≤ 1 s 自动保存，零丢失 | 实时防抖落盘且具备异常恢复 | 强退/拔 U 盘前写入测试 | E01 |

## Capabilities

| ID | Capability / Workstream | Owning Children | OKRs Moved |
| --- | --- | --- | --- |
| CAP-1 | 纯绿色单文件免安装与完全离线运行 | E01, E03 | OKR-1, OKR-2, OKR-3 |
| CAP-2 | 可拖拽双栏编辑与实时所见即所得渲染 | E01 | OKR-4 |
| CAP-3 | 用户目录路径配置、默认推荐与缺失重设 | E01, E03 | OKR-1, OKR-5 |
| CAP-4 | 启动即空白新文件、自动命名与 `.md` 自动存盘 | E01 | OKR-5 |
| CAP-5 | 简洁顶部菜单栏（新建 / 打开历史文件 / 路径设置） | E01 | OKR-2 |
| CAP-6 | `/` 快捷语法面板、底部字数统计与 Antigravity 多主题 | E02 | OKR-4 |
| CAP-7 | 便携图片插入（`assets/`）与 PDF/HTML 导出 | E03 | OKR-1 |

## Invariants

- **INV-1 — 纯绿色单文件交付：** The application shall execute as a single portable executable without an installer or administrator privileges.
- **INV-2 — 零系统注册表与受保护目录写入：** The application shall not write to the Windows Registry or OS-protected system directories.
- **INV-3 — 完全离线运行：** The application shall operate offline without initiating outbound network requests.
- **INV-4 — 用户目录配置与启动路径校验：** IF the active storage folder is missing at startup, THEN the application shall prompt for a new folder and save it.
- **INV-5 — 单一纯净工作界面：** The application shall display only the dual-pane main workspace at startup without extra splash or welcome windows.
- **INV-6 — 标准 Markdown 自动落盘：** The application shall automatically save created documents as standard `.md` files in the active storage folder.

## Done when

- Controlled MacBook Pro and USB-drive double-click launch succeeds 100% offline with zero admin rights (`OKR-1`, `INV-1`, `INV-2`, `INV-3`).
- Cold start reaches editable dual-pane workspace in ≤ 1 s (`OKR-2`, `INV-5`) with portable artifact ≤ 20 MB (`OKR-3`).
- 10k-char Markdown typing renders preview in ≤ 30 ms (`OKR-4`) and atomic auto-save persists `.md` within ≤ 1 s of pause (`OKR-5`, `INV-6`).
- V1.5 `/` palette, word count, sync scroll, and Antigravity themes (`E02`) plus V2 Win10/11 portable `.exe`, `assets/` images, and PDF/HTML export (`E03`) pass end-to-end checks.

## Boundaries

- Non-goal: Left-hand multi-project file tree, cloud account/sync, plugin marketplace, traditional installer, or outbound telemetry/network requests.
- Touch point: Local OS filesystem (`~/.markdown-cat/config.json`, active `.md` folder, and `assets/`) — shared across `E01`, `E02`, `E03`; owner: `epic-01`.
- Touch point: OS WebView / native print layer (WebKit on macOS, WebView2 Evergreen on Win10/11) — owner: `epic-01` (shell), `epic-03` (export bridge).

## References

- prd — _bmad-output/initiative-markdown-cat/prd-markdown-cat/prd-markdown-cat.md, section Capabilities Matrix
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/mockups/obsidian-workspace.html
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Invariants and decisions

## Notes

- Decision: 2026-12-13 — `OQ-1`（默认路径 `~/Documents/MarkdownCat` / `%USERPROFILE%\Documents\MarkdownCat`）、`OQ-2`（`YYYYMMDD-HHMMSS.md` 自动命名）与 `OQ-3`（Tauri v2 + CodeMirror 6 + `markdown-it`）均已由 `arch-spine-markdown-cat.md`（`AD-1`–`AD-5`）拍板收敛，无阻塞初始化的未决问题。
