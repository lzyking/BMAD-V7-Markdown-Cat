---
type: epic
title: "MacBook Pro 绿色单文件极简双栏编辑器（V1 MVP）"
parent: initiative-markdown-cat
covers:
  - CAP-1
  - CAP-2
  - CAP-3
  - CAP-4
  - CAP-5
okrs:
  - OKR-1
  - OKR-2
  - OKR-3
  - OKR-4
  - OKR-5
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-4
  - INV-5
  - INV-6
sources:
  - _bmad-output/initiative-markdown-cat/initiative-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/prd-markdown-cat/prd-markdown-cat.md
companions:
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/mockups/obsidian-workspace.html
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
refined: true
status: done
risk: medium
---

# MacBook Pro 绿色单文件极简双栏编辑器（V1 MVP）

## Description

面向受控 MacBook Pro 的单文件免安装离线 Markdown 编辑器（Tauri v2 + CodeMirror 6 + `markdown-it`），启动即进入唯一双栏工作区，自动校验用户目录配置并原子存盘 `.md` 文档。

## Outcome

Authors on restricted MacBook Pro laptops launch the portable `.app` without admin rights in ≤ 1 s, write Markdown with ≤ 30 ms live preview, and auto-save `.md` files with zero loss.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | 受控免安装运行率 | 无开源单文件工具 | MacBook Pro 无管理员权限 100% 运行 | MacBook Pro + U 盘直拷即跑 100% 通过 | MacBook Pro 与 Win10/11 均 100% 免安装运行 | 实机双击启动测试（每次发版） | S1 |
| OKR-2 | 冷启动耗时 | N/A | ≤ 2 s | ≤ 1 s | ≤ 0.5 s | 实机冷启动计时（每次发版） | S1 |
| OKR-3 | 单文件体积 | N/A | ≤ 50 MB | ≤ 20 MB | ≤ 10 MB | 构建产物大小检查（每次构建） | S1 |
| OKR-4 | 所见即所得延迟 | N/A | ≤ 100 ms | ≤ 30 ms | ≤ 16 ms | 万字文档连续键入基准测试 | S2 |
| OKR-5 | 自动存盘零丢失 | N/A | 停笔 ≤ 2 s 自动保存 `.md` | 停笔 ≤ 1 s 自动保存，零丢失 | 实时防抖落盘且具备异常恢复 | 强退/拔 U 盘前写入测试 | S2, S3 |

## Invariants

- **INV-1 — 纯绿色单文件交付：** The application shall execute as a single portable executable without an installer or administrator privileges.
- **INV-2 — 零系统注册表与受保护目录写入：** The application shall not write to the Windows Registry or OS-protected system directories.
- **INV-3 — 完全离线运行：** The application shall operate offline without initiating outbound network requests.
- **INV-4 — 用户目录配置与启动路径校验：** IF the active storage folder is missing at startup, THEN the application shall prompt for a new folder and save it.
- **INV-5 — 单一纯净工作界面：** The application shall display only the dual-pane main workspace at startup without extra splash or welcome windows.
- **INV-6 — 标准 Markdown 自动落盘：** The application shall automatically save created documents as standard `.md` files in the active storage folder.

## Requirements

- **E01-REQ-01 (OKR-1, OKR-3) — Portable offline bundle:** The Tauri Release build shall bundle all assets offline with `default-src 'self'` CSP under 20 MB.
- **E01-REQ-02 (OKR-2) — Zero-splash cold start:** WHEN launched on macOS, Host Core shall open the main dual-pane window within 1 second without a splash screen.
- **E01-REQ-03 — Storage config persistence:** Host Core shall read and preserve `~/.markdown-cat/config.json` with `~/Documents/MarkdownCat` as the default macOS folder.
- **E01-REQ-04 — Missing-path blocking modal:** IF `~/.markdown-cat/config.json` is absent or its folder is missing, THEN Workspace UI shall block editing until a valid folder is saved.
- **E01-REQ-05 — Unwritable folder rejection:** IF a selected storage folder lacks write permission, THEN the path modal shall display an error and stay open.
- **E01-REQ-06 — Resizable dual-pane workspace:** Workspace UI shall render left CodeMirror 6 source and right `markdown-it` preview panes with a 25%–75% draggable divider.
- **E01-REQ-07 — Divider double-click reset:** WHEN the user double-clicks the split divider, Workspace UI shall reset the split ratio to 50% and persist it.
- **E01-REQ-08 (OKR-4) — Live preview latency:** WHEN typing in a 10,000-character document, `markdown-it` shall update the preview pane within 30 ms.
- **E01-REQ-09 — Blank new document auto-naming:** WHEN startup completes or New is triggered, Host Core shall assign a local `YYYYMMDD-HHMMSS.md` filename with `-1` collision suffix.
- **E01-REQ-10 (OKR-5) — Debounced atomic auto-save:** WHEN editing pauses for 500 ms, Host Core shall atomically write the `.md` file via temp file, `fsync`, and rename.
- **E01-REQ-11 — Write-failure recovery status:** IF auto-save fails due to missing or read-only storage, THEN Workspace UI shall show a clickable failure badge preserving memory content.
- **E01-REQ-12 — Topbar New with flush:** WHEN the user triggers New or `Cmd/Ctrl+N`, Workspace UI shall flush pending edits before opening a blank timestamped document.
- **E01-REQ-13 — Quick-open history modal:** WHEN the user triggers Open History or `Cmd/Ctrl+O`, Workspace UI shall list active-folder `.md` files sorted by `mtime` descending with live search.
- **E01-REQ-14 (OKR-5) — Flush on switch and close:** WHEN switching documents, changing storage path, or closing the window, Workspace UI shall flush pending edits before unloading.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | Portable Cold-Start Workspace & Storage Path Setup | `E01-REQ-01`, `E01-REQ-02`, `E01-REQ-03`, `E01-REQ-04`, `E01-REQ-05` | `INV-1`, `INV-2`, `INV-3`, `INV-4`, `INV-5` | `OKR-1`, `OKR-2`, `OKR-3` |
| **S2** | Dual-Pane Live Editor, Auto-Naming & Atomic Auto-Save | `E01-REQ-06`, `E01-REQ-07`, `E01-REQ-08`, `E01-REQ-09`, `E01-REQ-10`, `E01-REQ-11` | `INV-5`, `INV-6` | `OKR-4`, `OKR-5` |
| **S3** | Minimal Topbar New, Quick-Open History & Path Switch | `E01-REQ-12`, `E01-REQ-13`, `E01-REQ-14` | `INV-4`, `INV-6` | `OKR-2`, `OKR-5` |

## Done when

- Portable macOS `.app` launches offline from a USB drive or non-admin account in ≤ 1 s (`OKR-1`, `OKR-2`, `INV-1`, `INV-2`, `INV-3`) with bundle ≤ 20 MB (`OKR-3`).
- Missing or deleted storage folder triggers the blocking path modal (`INV-4`) and persists `~/.markdown-cat/config.json`.
- 10,000-char Markdown edits render in ≤ 30 ms (`OKR-4`), auto-name as `YYYYMMDD-HHMMSS.md`, and atomically auto-save within 1 s (`OKR-5`, `INV-6`).
- Topbar New (`Cmd/Ctrl+N`), Quick-Open History (`Cmd/Ctrl+O`), and Storage Path (`Cmd/Ctrl+,`) flush pending edits with zero data loss (`OKR-5`).

## Boundaries

- Non-goal: `/` syntax palette, word count, sync scroll, multi-theme switcher (`epic-02`); Windows `.exe`, `assets/` image copy, PDF/HTML export (`epic-03`).
- Touch point: `~/.markdown-cat/config.json` (`StorageConfig`) — unknown fields preserved for `epic-02` (`ThemePreset`) and `epic-03` (Windows defaults).
- Touch point: `--mc-*` CSS custom properties (`DESIGN.md`) — consumed by `epic-01` and extended by `epic-02`.

## References

- parent — _bmad-output/initiative-markdown-cat/initiative-markdown-cat.md, section Capabilities
- prd — _bmad-output/initiative-markdown-cat/prd-markdown-cat/prd-markdown-cat.md, section Epic map
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/mockups/obsidian-workspace.html
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Invariants and decisions

## Notes

- Decision: 2026-12-13 — `prd-epic` skipped because `prd-markdown-cat.md`, `DESIGN.md`, `EXPERIENCE.md`, and `arch-spine-markdown-cat.md` settle all E01 journeys, failure paths, and OKR bands.
- Decision: 2026-12-13 — Sequenced S1 -> S2 -> S3 as one vertical codebase lane (`src/` + `src-tauri/`).
- Assumption: `arch-epic-01` (`tickets/epic-01/arch-epic-01/contract.md`) is planned in `arch-spine-markdown-cat.md` for exact IPC command signatures and CodeMirror 6 state machine; builders may run `arch-epic` with Winston first or implement directly from `arch-spine` + `EXPERIENCE.md`.
