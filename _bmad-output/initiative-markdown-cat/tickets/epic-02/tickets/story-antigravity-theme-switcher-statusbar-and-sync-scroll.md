---
id: 1
type: story
title: "Antigravity 多主题切换、状态栏基线与双栏同步滚动"
parent: epic-02
covers:
  - E02-REQ-06
  - E02-REQ-07
  - E02-REQ-08
  - E02-REQ-09
  - E02-REQ-10
  - E02-REQ-11
  - E02-REQ-12
okrs:
  - OKR-4
invariants:
  - INV-1
  - INV-2
  - INV-3
  - INV-5
context:
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/DESIGN.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/mockups/epic-02-prototype.html
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
after:
  - epic-01
refined: true
hitl: false
risk: low
---

# Antigravity 多主题切换、状态栏基线与双栏同步滚动

## Description

Writers see live `{words} 字 · {chars} 字符` counts, toggle dual-pane sync scroll in the 24 px statusbar, and switch between three Antigravity `--mc-*` themes from topbar or statusbar without reload or flicker.

## Requirements

- **E02-REQ-06 (OKR-4) — Live CJK and word counter:** WHEN document content changes, Statusbar shall update `{words} 字 · {chars} 字符` within the 30 ms render budget.
- **E02-REQ-07 — Default sync scroll and toggle:** Workspace UI shall enable dual-pane sync scroll at startup and toggle it via the persistent statusbar `同步滚动` button.
- **E02-REQ-08 — Loop-free bidirectional scroll sync:** WHEN either pane scrolls with sync enabled and the source pane is scrollable, Workspace UI shall sync the opposite pane using an `isSyncing` guard.
- **E02-REQ-09 — Three static Antigravity themes:** Workspace UI shall provide `Obsidian Studio`, `Midnight Graphite`, and `Paper Studio` palettes via `--mc-*` CSS variables on `document.documentElement.dataset.theme`.
- **E02-REQ-10 (OKR-4) — Dual-entry flicker-free theme switch:** WHEN the writer selects a theme from the topbar `主题` or statusbar picker, Workspace UI shall apply it synchronously without reload.
- **E02-REQ-11 — Theme config persistence and fallback:** Host Core shall persist `theme` in `~/.markdown-cat/config.json` and fall back to `Obsidian Studio` if missing or unknown.
- **E02-REQ-12 — Theme write-failure resilience:** IF saving `theme` to `~/.markdown-cat/config.json` fails, THEN Workspace UI shall keep the active session theme and show the save-failed badge.

## Invariants & Boundaries

- Binding invariants: `INV-1` (纯绿色单文件交付), `INV-2` (零系统注册表与受保护目录写入), `INV-3` (完全离线运行), `INV-5` (单一纯净工作界面)
- Must not change: Existing `StorageConfig` fields (`version`, `storage_dir`, `split_ratio`), debounced `.md` auto-save queue, and topbar New / Open History / Storage Path flows.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-06 | Type CJK + English words in a 10,000-char document | Statusbar shows accurate `{words} 字 · {chars} 字符` within `<= 30 ms` (`OKR-4`) | Unit test + performance test |
| E02-REQ-07 | Launch app and click statusbar `同步滚动: 开` | Starts enabled; clicking toggles label to `同步滚动: 关` and disables scroll sync | Unit / DOM test |
| E02-REQ-08 | Scroll source or preview pane with sync on; test non-scrollable pane (`scrollHeight <= clientHeight`) | Opposite pane scrolls proportionally without feedback loop; non-scrollable pane skips sync | Unit / DOM test |
| E02-REQ-09 | Switch `dataset.theme` across all 3 presets | All `--mc-*` tokens in `DESIGN.md` apply to editor, preview, topbar, and statusbar | CSS / DOM test |
| E02-REQ-10 | Select `Paper Studio` from topbar `主题` or statusbar picker | Both topbar/statusbar indicators update synchronously without page reload | DOM / integration test |
| E02-REQ-11 | Persist `theme` via config save; reload with missing or unknown `theme` | Valid `theme` restores on startup; missing/unknown falls back to `Obsidian Studio` | Rust + frontend test |
| E02-REQ-12 | Simulate read-only/unwritable `~/.markdown-cat/config.json` during theme switch | Active UI keeps chosen theme and displays topbar save-failed badge | Negative test |

Verify: Launch the app, switch themes from both topbar `主题` and statusbar picker, confirm `~/.markdown-cat/config.json` persists `theme` across restart, type mixed CJK/English text to verify live word count, and scroll a long document to verify bidirectional sync and toggle.

## References

- parent — _bmad-output/initiative-markdown-cat/tickets/epic-02/epic-02.md, section Requirements
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/DESIGN.md
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/EXPERIENCE.md#component-patterns
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/mockups/epic-02-prototype.html
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Capability map
