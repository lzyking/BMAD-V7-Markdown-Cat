---
type: epic
title: "写作效率与 Antigravity 视觉增强（V1.5）"
parent: initiative-markdown-cat
covers:
  - CAP-6
okrs:
  - OKR-4
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-5
sources:
  - _bmad-output/initiative-markdown-cat/initiative-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/prd-markdown-cat/prd-markdown-cat.md
companions:
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/ux-epic-epic-02.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/DESIGN.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/mockups/epic-02-prototype.html
after:
  - epic-01
refined: true
risk: low
---

# 写作效率与 Antigravity 视觉增强（V1.5）

## Description

为初学者与高频写作者提供 `/` 快捷语法命令面板、底部字数统计、双栏同步滚动及 Antigravity 风格多套 Theme 切换，基于 `epic-01` 的双栏工作区与 `--mc-*` CSS 变量体系扩展。

## Outcome

Writers trigger `/` to insert common Markdown syntax, monitor real-time word count, scroll both panes in sync, and switch Antigravity themes without flicker or ≥ 30 ms render regression.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-4 | 所见即所得延迟 | N/A | ≤ 100 ms | ≤ 30 ms | ≤ 16 ms | 万字文档连续键入基准测试 | S1, S2 |

## Invariants

- **INV-1 — 纯绿色单文件交付：** The application shall execute as a single portable executable without an installer or administrator privileges.
- **INV-2 — 零系统注册表与受保护目录写入：** The application shall not write to the Windows Registry or OS-protected system directories.
- **INV-3 — 完全离线运行：** The application shall operate offline without initiating outbound network requests.
- **INV-5 — 单一纯净工作界面：** The application shall display only the dual-pane main workspace at startup without extra splash or welcome windows.

## Requirements

- **E02-REQ-01 — Slash trigger:** WHEN the writer types `/` at line start or after whitespace, Source Editor shall open the 13-item slash popover below the caret.
- **E02-REQ-02 — Slash URL and path guard:** WHILE typing `/` inside a URL or file path, Source Editor shall keep the slash popover closed.
- **E02-REQ-03 — Slash filtering and insertion:** WHEN the writer types filter text or presses `ArrowUp`/`ArrowDown`/`Enter`, Slash Popover shall filter and insert the highlighted Markdown syntax.
- **E02-REQ-04 — Slash dismiss and empty match:** IF no slash item matches after continued typing or `Esc` or `Backspace` over `/`, THEN Slash Popover shall close preserving typed text.
- **E02-REQ-05 — Slash viewport flip:** IF viewport space below the caret is insufficient, THEN Slash Popover shall flip above the caret without clipping behind the statusbar.
- **E02-REQ-06 (OKR-4) — Live CJK and word counter:** WHEN document content changes, Statusbar shall update `{words} 字 · {chars} 字符` within the 30 ms render budget.
- **E02-REQ-07 — Default sync scroll and toggle:** Workspace UI shall enable dual-pane sync scroll at startup and toggle it via the persistent statusbar `同步滚动` button.
- **E02-REQ-08 — Loop-free bidirectional scroll sync:** WHEN either pane scrolls with sync enabled and the source pane is scrollable, Workspace UI shall sync the opposite pane using an `isSyncing` guard.
- **E02-REQ-09 — Three static Antigravity themes:** Workspace UI shall provide `Obsidian Studio`, `Midnight Graphite`, and `Paper Studio` palettes via `--mc-*` CSS variables on `document.documentElement.dataset.theme`.
- **E02-REQ-10 (OKR-4) — Dual-entry flicker-free theme switch:** WHEN the writer selects a theme from the topbar `主题` or statusbar picker, Workspace UI shall apply it synchronously without reload.
- **E02-REQ-11 — Theme config persistence and fallback:** Host Core shall persist `theme` in `~/.markdown-cat/config.json` and fall back to `Obsidian Studio` if missing or unknown.
- **E02-REQ-12 — Theme write-failure resilience:** IF saving `theme` to `~/.markdown-cat/config.json` fails, THEN Workspace UI shall keep the active session theme and show the save-failed badge.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **S1** | Antigravity 多主题切换、状态栏基线与双栏同步滚动 | `E02-REQ-06`, `E02-REQ-07`, `E02-REQ-08`, `E02-REQ-09`, `E02-REQ-10`, `E02-REQ-11`, `E02-REQ-12` | `INV-1`, `INV-2`, `INV-3`, `INV-5` | `OKR-4` |
| **S2** | `/` 快捷语法命令面板与键盘插入 | `E02-REQ-01`, `E02-REQ-02`, `E02-REQ-03`, `E02-REQ-04`, `E02-REQ-05` | `INV-3`, `INV-5` | `OKR-4` |

## Done when

- Typing `/` opens the syntax palette and inserts `#`, `##`, `###`, divider, and task-list items accurately.
- Status bar updates word count live and dual-pane sync scroll tracks source and preview positions.
- Switching Antigravity `--mc-*` themes applies immediately without page reload or > 30 ms render regression (`OKR-4`).

## Boundaries

- Non-goal: Custom user-authored theme marketplace or plugin scripts.
- Touch point: `~/.markdown-cat/config.json` (`ThemePreset` persistence) and `--mc-*` CSS tokens — inherited from `epic-01`.

## References

- parent — _bmad-output/initiative-markdown-cat/initiative-markdown-cat.md, section Capabilities
- prd — _bmad-output/initiative-markdown-cat/prd-markdown-cat/prd-markdown-cat.md, section Epic map
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md#key-flows
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/ux-epic-epic-02.md
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/DESIGN.md
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/EXPERIENCE.md#component-patterns
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/mockups/epic-02-prototype.html
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Capability map

## Notes

- Decision: 2026-12-13 — `prd-epic` skipped because `prd-markdown-cat.md`, `ux-epic-epic-02` (`DESIGN.md`, `EXPERIENCE.md`, `epic-02-prototype.html`), and `arch-spine-markdown-cat.md` settle all `CAP-6` flows, edge cases, and `OKR-4` targets with zero blocking open questions.
- Decision: 2026-12-13 — `arch-epic` skipped; `StorageConfig.extra` and `--mc-*` CSS custom properties cover `epic-02` integration without new backend contracts. Sequenced S1 -> S2 as one vertical codebase lane (`src/`).
