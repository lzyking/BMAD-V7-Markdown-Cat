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
after:
  - epic-01
refined: false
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
| OKR-4 | 所见即所得延迟 | N/A | ≤ 100 ms | ≤ 30 ms | ≤ 16 ms | 万字文档连续键入基准测试 | TBD |

## Invariants

- **INV-1 — 纯绿色单文件交付：** The application shall execute as a single portable executable without an installer or administrator privileges.
- **INV-2 — 零系统注册表与受保护目录写入：** The application shall not write to the Windows Registry or OS-protected system directories.
- **INV-3 — 完全离线运行：** The application shall operate offline without initiating outbound network requests.
- **INV-5 — 单一纯净工作界面：** The application shall display only the dual-pane main workspace at startup without extra splash or welcome windows.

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
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Capability map
