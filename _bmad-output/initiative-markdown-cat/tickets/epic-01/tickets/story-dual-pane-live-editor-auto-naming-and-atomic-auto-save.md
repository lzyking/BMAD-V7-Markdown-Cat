---
id: 2
type: story
title: "Dual-pane live editor, auto-naming, and atomic auto-save"
parent: epic-01
covers:
  - E01-REQ-06
  - E01-REQ-07
  - E01-REQ-08
  - E01-REQ-09
  - E01-REQ-10
  - E01-REQ-11
okrs:
  - OKR-4
  - OKR-5
invariants:
  - INV-5
  - INV-6
context:
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/mockups/obsidian-workspace.html
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
after:
  - 1
refined: true
hitl: false
risk: medium
---

# Dual-pane live editor, auto-naming, and atomic auto-save

## Description

Delivers the core writing loop: resizable CodeMirror 6 + `markdown-it` dual panes, `YYYYMMDD-HHMMSS.md` auto-naming for blank documents, 500 ms debounced atomic disk writes, and failure-safe status feedback.

## Requirements

- **E01-REQ-06 — Resizable dual-pane workspace:** Workspace UI shall render left CodeMirror 6 source and right `markdown-it` preview panes with a 25%–75% draggable divider.
- **E01-REQ-07 — Divider double-click reset:** WHEN the user double-clicks the split divider, Workspace UI shall reset the split ratio to 50% and persist it.
- **E01-REQ-08 (OKR-4) — Live preview latency:** WHEN typing in a 10,000-character document, `markdown-it` shall update the preview pane within 30 ms.
- **E01-REQ-09 — Blank new document auto-naming:** WHEN startup completes or New is triggered, Host Core shall assign a local `YYYYMMDD-HHMMSS.md` filename with `-1` collision suffix.
- **E01-REQ-10 (OKR-5) — Debounced atomic auto-save:** WHEN editing pauses for 500 ms, Host Core shall atomically write the `.md` file via temp file, `fsync`, and rename.
- **E01-REQ-11 — Write-failure recovery status:** IF auto-save fails due to missing or read-only storage, THEN Workspace UI shall show a clickable failure badge preserving memory content.

## Invariants & Boundaries

- Binding invariants: `INV-5` (single dual-pane window), `INV-6` (standard `.md` auto-save).
- Must not change: `~/.markdown-cat/config.json` path validation and startup modal behavior from story 1.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-06 / 07 | Drag divider beyond 20%, then double-click | Ratio clamps to 25%–75%, resets to 50%, persists in `config.json` | UI interaction test |
| E01-REQ-08 | Continuous typing in 10k-char Markdown doc | `markdown-it` render completes in ≤ 30 ms | `EditorView.updateListener` benchmark |
| E01-REQ-09 | Start twice within 1 second | Filenames `YYYYMMDD-HHMMSS.md` and `...-1.md` assigned | Unit test on naming helper |
| E01-REQ-10 | Type Markdown and pause 1 s | Topbar shows `保存中…` → `已自动保存`; `.md` intact on disk | Atomic write integration test |
| E01-REQ-11 | Revoke folder write permission mid-edit | Red failure badge appears; editor keeps unsaved text; click opens path modal | Negative I/O test |

Verify: Launch the app, type headings/lists/code into the blank timestamped file, drag and double-click the divider, pause 1 s to confirm `.md` on disk, and verify render ≤ 30 ms on a 10k-char document.

## References

- parent — _bmad-output/initiative-markdown-cat/tickets/epic-01/epic-01.md, section Requirements
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md, section Components
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md#component-patterns
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md#state-patterns
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Invariants and decisions

## Notes

- None.
