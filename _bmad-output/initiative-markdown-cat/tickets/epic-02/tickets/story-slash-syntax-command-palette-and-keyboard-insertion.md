---
id: 2
type: story
title: "/ 快捷语法命令面板与键盘插入"
parent: epic-02
covers:
  - E02-REQ-01
  - E02-REQ-02
  - E02-REQ-03
  - E02-REQ-04
  - E02-REQ-05
okrs:
  - OKR-4
invariants:
  - INV-3
  - INV-5
context:
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/DESIGN.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/mockups/epic-02-prototype.html
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
after:
  - 1
refined: true
hitl: false
risk: low
---

# / 快捷语法命令面板与键盘插入

## Description

Writers type `/` at line start or after whitespace to open a 13-item Markdown syntax popover, filter and insert via keyboard, and see the preview pane update within 30 ms.

## Requirements

- **E02-REQ-01 — Slash trigger:** WHEN the writer types `/` at line start or after whitespace, Source Editor shall open the 13-item slash popover below the caret.
- **E02-REQ-02 — Slash URL and path guard:** WHILE typing `/` inside a URL or file path, Source Editor shall keep the slash popover closed.
- **E02-REQ-03 — Slash filtering and insertion:** WHEN the writer types filter text or presses `ArrowUp`/`ArrowDown`/`Enter`, Slash Popover shall filter and insert the highlighted Markdown syntax.
- **E02-REQ-04 — Slash dismiss and empty match:** IF no slash item matches after continued typing or `Esc` or `Backspace` over `/`, THEN Slash Popover shall close preserving typed text.
- **E02-REQ-05 — Slash viewport flip:** IF viewport space below the caret is insufficient, THEN Slash Popover shall flip above the caret without clipping behind the statusbar.

## Invariants & Boundaries

- Binding invariants: `INV-3` (完全离线运行), `INV-5` (单一纯净工作界面)
- Must not change: CodeMirror 6 undo/redo history, existing `Tab` indentation, and `markdown-it` `html: false` sanitization.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E02-REQ-01 | Type `/` at line start or after space | 13-item slash popover opens anchored below caret with item 1 highlighted | Unit / DOM test |
| E02-REQ-02 | Type `https://example.com` or `src/main` | Slash popover remains closed | Unit / DOM test |
| E02-REQ-03 | Type `/to`, press `ArrowDown`/`ArrowUp`/`Enter` | Filters to matching items, inserts `- [ ] ` replacing `/to`, places caret, updates preview in `<= 30 ms` | Unit / DOM test |
| E02-REQ-04 | Type `/zzz` then another char, press `Esc`, or `Backspace` over `/` | Shows empty-match hint on first mismatch; closes on extra char, `Esc`, or `Backspace` preserving raw text | Negative / DOM test |
| E02-REQ-05 | Trigger `/` near bottom or right edge of editor above 24 px statusbar | Popover flips above caret and clamps horizontally so all items and `关闭菜单 esc` stay visible | DOM / layout test |

Verify: Type `/to` in the source pane, press `Enter` to insert `- [ ] `, confirm the preview renders a task checkbox immediately, and test `https://` suppression plus bottom-edge popover flip.

## References

- parent — _bmad-output/initiative-markdown-cat/tickets/epic-02/epic-02.md, section Requirements
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/DESIGN.md
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/EXPERIENCE.md#component-patterns
- design — _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/mockups/epic-02-prototype.html
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Capability map
