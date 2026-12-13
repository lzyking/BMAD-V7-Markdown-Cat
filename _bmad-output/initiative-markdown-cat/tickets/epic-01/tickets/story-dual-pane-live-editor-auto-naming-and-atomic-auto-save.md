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
  - INV-4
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

- **E01-REQ-06 — Resizable dual-pane workspace:** Workspace UI shall render left CodeMirror 6 source and right `markdown-it` preview panes (`html: false`, with link/image URIs decoded, trimmed, and lowercased before matching the `http:`, `https:`, `mailto:`, and relative/fragment allowlist, blocking `javascript:`, `vbscript:`, `data:`, and `file:`, and intercepting preview link clicks so WebView never navigates away from the editor) with a 25%–75% draggable divider, persisting `splitRatio` (`0.25`–`0.75` finite float, default `0.5`) on drag end (`pointerup` / `pointercancel`) via serialized read-modify-atomic-write to `~/.markdown-cat/config.json`, clamping out-of-range finite numbers to `[0.25, 0.75]`, falling back to `0.5` on missing or non-finite values, and keeping `splitRatio` write failures in memory/logs without triggering `E01-REQ-11`.
- **E01-REQ-07 — Divider double-click reset:** WHEN the user double-clicks the split divider, Workspace UI shall reset `splitRatio` to `0.5` (50%) and persist it via the same serialized read-modify-atomic-write to `~/.markdown-cat/config.json` as `E01-REQ-06`.
- **E01-REQ-08 (OKR-4) — Live preview latency:** WHEN `docChanged` occurs while typing in a 10,000-character document, `markdown-it` shall coalesce rapid bursts via `requestAnimationFrame` (skipping intermediate frames while ensuring the final snapshot renders on idle), complete each executed parse + preview DOM update within 30 ms, and preserve the preview pane's `scrollTop` across DOM updates.
- **E01-REQ-09 — Blank new document auto-naming:** WHEN startup completes, Host Core shall assign a local `YYYYMMDD-HHMMSS.md` filename in memory without creating a 0-byte file on disk; on first write under the per-document lock, Host Core shall write and `fsync` the hidden non-`.md` temp file first and place it at the target path atomically without overwriting existing files using sequential suffixes (`-1`, `-2`, …) (cleaning up any placeholder on failure), binding that resolved path for all subsequent overwrites except `E01-REQ-11` recovery re-binding.
- **E01-REQ-10 (OKR-5) — Debounced atomic auto-save:** WHEN editing pauses for 500 ms (or on intercepted `CloseRequested` if dirty, excluding unbound empty buffers even if edited and cleared before first write, and including cleared empty content after prior disk writes), Host Core shall serialize per-document writes via a unique same-directory hidden non-`.md` temp file, `fsync`, and rename; Workspace UI shall leave the initial unedited state unmarked, clear `已自动保存` upon new edits entering the debounce window, display `保存中…` → `已自动保存` only when the completed revision matches the latest edit revision (re-scheduling if newer edits arrived mid-save), prevent re-entrant `CloseRequested` handling, and if close-flush fails, block window close via `E01-REQ-11` while offering an explicit "Discard unsaved changes and close" confirmation escape hatch.
- **E01-REQ-11 — Write-failure recovery status:** IF auto-save fails due to any storage I/O error, THEN Workspace UI shall preserve memory content and show a clickable red failure badge (continuing 500 ms auto-save retries on subsequent edits and clearing the badge if a write succeeds); clicking the badge opens the Story 1.1 path modal in a cancellable recovery mode (keeping memory and badge unchanged if cancelled), and confirming a valid folder resolves collisions using the document's existing filename (or assigned base name) per `E01-REQ-09`, re-binds the target path, immediately triggers an atomic write of the latest memory snapshot, and clears the badge only after the write succeeds.

## Invariants & Boundaries

- Binding invariants: `INV-4` (consumed/respected without modifying Story 1.1), `INV-5` (single dual-pane window), `INV-6` (standard `.md` auto-save).
- Must not change: `~/.markdown-cat/config.json` path validation and startup modal behavior from story 1 (Story 1.2's layout persistence only reads/updates `splitRatio`, while `E01-REQ-11` recovery invokes Story 1.1's modal in cancellable mode to update `storagePath`, both sharing the Host Core serialized read-modify-atomic-write channel preserving all existing and unknown fields; naming helper remains reusable for Story 1.3 `New`).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-06 / 07 | Drag divider beyond `< 25%` and `> 75%`, double-click, load out-of-range/non-finite `splitRatio` with unknown fields, or fail `config.json` write | Ratio clamps to `0.25`–`0.75` (or falls back to `0.5`), resets to `0.5`, persists in `config.json` preserving `storagePath` & unknown fields; `splitRatio` write failure does not trigger `E01-REQ-11` | UI interaction & config test |
| E01-REQ-08 | Continuous typing in 10k-char mixed GFM doc (headings, nested lists, tables, code blocks) while preview is scrolled | Only `docChanged` triggers `rAF`-coalesced `markdown-it` parse + DOM update in ≤ 30 ms per execution; final snapshot matches source on idle; preview `scrollTop` is preserved | `EditorView.updateListener` to DOM benchmark |
| E01-REQ-06 / 08 (Security) | Input `<script>`, `onerror=`, `JaVaScRiPt:`, encoded URI, `vbscript:`, `data:text/html`, `file:` image/link, and click preview links | Preview escapes raw HTML (`html: false`), blocks non-allowlisted normalized URI schemes, and never navigates the WebView away from the editor | Negative XSS & navigation test |
| E01-REQ-09 | (a) Invoke Host Core first-write/naming API 3× concurrently/sequentially when `...-1.md` exists; (b) Single-window UI launch, edit, and multi-save | (a) Existing `...-1.md` untouched; 3 files created as `YYYYMMDD-HHMMSS.md`, `...-2.md`, `...-3.md`; (b) Single window creates 1 bound file and overwrites it on subsequent saves | Backend integration & UI state test |
| E01-REQ-10 | Type & clear before first save; pause 1 s after edit; type mid-save; clear saved file & pause 1 s; close window `< 500 ms` after typing | Unbound cleared buffer creates no 0-byte file; debounce clears `已自动保存`; unique same-dir hidden temp file used; `保存中…` → `已自动保存` only when latest revision settles; saved-then-cleared writes 0 bytes; close flush loses zero edits | Atomic write & close-flush integration test |
| E01-REQ-11 | Revoke write permission or simulate `ENOSPC` mid-edit, trigger close (test both cancel/discard escape hatch and recovery), cancel modal, then confirm new folder containing `YYYYMMDD-HHMMSS.md` | Close is blocked with red badge & memory preserved (or exits only on explicit discard confirmation); cancelling modal keeps state; confirming new folder resolves collision on existing filename, saves memory buffer, and clears badge | Negative I/O & recovery test |

## References

- parent — _bmad-output/initiative-markdown-cat/tickets/epic-01/epic-01.md, section Requirements
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md, section Components
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md#component-patterns
- design — _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md#state-patterns
- architecture — _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md, section Invariants and decisions

## Notes

- None.
