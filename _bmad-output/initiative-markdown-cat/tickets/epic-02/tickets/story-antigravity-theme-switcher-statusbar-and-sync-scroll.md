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

Writers see live `{words} 字 · {chars} 字符` counts, toggle dual-pane sync scroll in the statusbar, and switch between three Antigravity themes from topbar or statusbar without reload or flicker.

## Requirements

- **E02-REQ-06 (OKR-4) — Live CJK and word counter:** WHEN document content changes, Statusbar shall update `{words} 字 · {chars} 字符` within the 30 ms render budget (`words` = CJK ideographs/kana/hangul excluding punctuation + contiguous `[A-Za-z0-9]+` tokens; `chars` = `text.length` including spaces and punctuation).
- **E02-REQ-07 — Default sync scroll and toggle:** Workspace UI shall enable dual-pane sync scroll at startup (`同步滚动: 开`) and toggle between `同步滚动: 开` and `同步滚动: 关` via the session-only 24 px statusbar button (non-wrapping, non-shrinking controls).
- **E02-REQ-08 — Loop-free bidirectional scroll sync:** WHEN either pane scrolls with sync enabled and both panes are scrollable, Workspace UI shall immediately (without smooth-scroll animation) sync the opposite pane proportionally within `[0, 1]`, skip no-op updates (`< 1 px`), guard against asynchronous/cross-frame scroll feedback loops, and reset scroll positions on `New` or history load.
- **E02-REQ-09 — Three static Antigravity themes:** Workspace UI shall provide `Obsidian Studio` (`obsidian`), `Midnight Graphite` (`graphite`), and `Paper Studio` (`paper`) palettes via `--mc-*` CSS variables on `document.documentElement.dataset.theme`, with all editor surfaces, caret, selection, and syntax styles bound to `--mc-*` tokens (zero hardcoded colors).
- **E02-REQ-10 (OKR-4) — Dual-entry flicker-free theme switch:** WHEN the writer activates topbar `主题` or the statusbar theme picker (displaying the active theme name), Workspace UI shall toggle or re-anchor a single-instance `theme-popover` (initial highlight on active theme, wraparound `↑`/`↓`, `Enter`/`Esc`/outside-click close excluding triggers, focus restore), apply the selected theme synchronously without reload, and close without redundant writes if already active.
- **E02-REQ-11 — Theme config persistence and fallback:** Host Core shall persist `theme` (exact lowercase `"obsidian"` | `"graphite"` | `"paper"`) as a top-level key in `~/.markdown-cat/config.json` via `StorageConfig.extra` (preserving other unknown `extra` keys), resolve and apply the startup theme before first visible paint, and fall back in-memory without overwriting if the config or `theme` is missing, malformed, or unknown.
- **E02-REQ-12 — Theme write-failure resilience:** Host Core/UI shall serialize or last-write-wins order theme writes; IF saving `theme` fails, THEN Workspace UI shall keep the active session theme, track `theme` save failure independently from `.md` document save failure so neither clears the other's topbar save-failed badge, and clear the `theme` failure state on a subsequent latest successful `theme` save.

## Invariants & Boundaries

- Binding invariants: `INV-1` (纯绿色单文件交付), `INV-2` (零系统注册表与受保护目录写入), `INV-3` (完全离线运行), `INV-5` (单一纯净工作界面)
- Must not change: Existing `StorageConfig` fields (`version`, `storage_dir`, `split_ratio`), debounced `.md` auto-save queue, and topbar New / Open History / Storage Path flows.
- Out of scope: `/` slash syntax command palette (`E02-REQ-01..05` / `slash-popover`), covered by Story 2.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-06 | Empty doc (`""`), whitespace/CJK punctuation (`"  ，。"`), mixed text (`"你好 snake_case 123!"`), and 10,000-char document | Empty shows `0 字 · 0 字符`; whitespace/punctuation shows `0 字 · N 字符`; mixed text counts `5 字`; 10,000-char update finishes in `<= 30 ms` (`OKR-4`) | Unit test + performance test |
| E02-REQ-07 | Launch app and click statusbar `同步滚动: 开` | Starts enabled; clicking toggles label to `同步滚动: 关` and disables scroll sync | Unit / DOM test |
| E02-REQ-08 | Scroll either pane; overscroll/negative offset; non-scrollable source or target; `< 1 px` delta; delayed passive `scroll` event | Opposite pane syncs within `[0, max]`; non-scrollable or `< 1 px` skips; passive/cross-frame `scroll` does not bounce back while subsequent user scroll syncs normally | Unit / DOM test |
| E02-REQ-09 | Switch `dataset.theme` across `obsidian`, `graphite`, `paper` | All `--mc-*` tokens in `DESIGN.md` (including `--mc-syntax-*`) apply synchronously to editor, preview, topbar, and statusbar without editor remount | CSS / DOM test |
| E02-REQ-10 | Toggle same trigger, switch between topbar `主题` and statusbar picker, navigate `↑`/`↓`/`Enter`/`Esc` or click outside, select `paper` | Popover anchors per `DESIGN.md`, toggles/re-anchors cleanly, restores focus on close, updates statusbar label to `Paper Studio` synchronously without reload | DOM / integration test |
| E02-REQ-11 | Persist `theme` via `StorageConfig.extra` alongside extra keys; startup with `paper`, legacy config, malformed JSON, non-string, or `"Paper"` | Valid `theme` applies before first paint and preserves `StorageConfig` + extra keys; invalid/corrupt cases fall back in-memory to `obsidian` without overwriting file | Rust + frontend test |
| E02-REQ-12 | Rapidly switch themes with out-of-order/failed write; switch theme while `.md` save-failed is active; restore writability and retry | Latest theme wins; active UI keeps theme and shows badge; `.md` and `theme` failure states do not clear each other; subsequent `theme` save clears only `theme` failure | Negative test |

## References

- parent — _bmad-output/initiative-markdown-cat/tickets/epic-02/epic-02.md, section Requirements
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/DESIGN.md
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/EXPERIENCE.md#component-patterns
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/mockups/epic-02-prototype.html
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Capability map
