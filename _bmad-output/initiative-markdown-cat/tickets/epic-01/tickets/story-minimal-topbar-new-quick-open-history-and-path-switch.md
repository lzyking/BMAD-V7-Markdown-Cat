---
id: 3
type: story
title: "Minimal topbar New, Quick-Open History, and path switch"
parent: epic-01
covers:
  - E01-REQ-12
  - E01-REQ-13
  - E01-REQ-14
okrs:
  - OKR-2
  - OKR-5
invariants:
  - INV-4
  - INV-6
context:
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/mockups/obsidian-workspace.html
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
after:
  - 2
refined: true
hitl: false
risk: low
---

# Minimal topbar New, Quick-Open History, and path switch

## Description

Completes the V1 document lifecycle: minimal topbar actions and shortcuts for creating blank documents, searching/opening recent `.md` files, switching storage paths, and flushing edits on every switch or close.

## Requirements

- **E01-REQ-12 — Topbar New with flush:** WHEN the user triggers New or `Cmd/Ctrl+N`, Workspace UI shall flush pending edits before opening a blank timestamped document.
- **E01-REQ-13 — Quick-open history modal:** WHEN the user triggers Open History or `Cmd/Ctrl+O`, Workspace UI shall list active-folder `.md` files sorted by `mtime` descending with live search.
- **E01-REQ-14 (OKR-5) — Flush on switch and close:** WHEN switching documents, changing storage path, or closing the window, Workspace UI shall flush pending edits before unloading.

## Invariants & Boundaries

- Binding invariants: `INV-4` (storage path check & update), `INV-6` (standard `.md` auto-save).
- Must not change: Dual-pane rendering latency and atomic write protocol from story 2.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-12 | Edit doc, immediately press `Cmd/Ctrl+N` | Prior `.md` flushed to disk; new blank `YYYYMMDD-HHMMSS.md` focused | Integration test |
| E01-REQ-13 | Press `Cmd/Ctrl+O`, filter, `↓`/`Enter`, `Esc` | Sorted `mtime` list filters live, opens target `.md`, handles empty/no-match | UI modal test |
| E01-REQ-14 | Edit doc, immediately close window or change path | Disk `.md` contains final keystrokes before exit/switch | Close-flush integration test |

Verify: Edit a note, press `Cmd/Ctrl+O` to search and open a previous `.md` file, press `Cmd/Ctrl+N` for a blank note, switch storage folder via `存储路径`, and close the app immediately after typing; confirm zero lost edits.

## References

- parent — _bmad-output/initiative-markdown-cat/tickets/epic-01/epic-01.md, section Requirements
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md#component-patterns
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md#interaction-primitives
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md#key-flows
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Consistency conventions

## Notes

- None.
