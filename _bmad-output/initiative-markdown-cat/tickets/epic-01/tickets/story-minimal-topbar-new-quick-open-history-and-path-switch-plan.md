---
title: 'Minimal topbar New, Quick-Open History, and path switch'
type: feature
ticket: '3'
created: '2026-12-13'
status: built
baseline_revision: '23ce808a4558383b6b31c3924f885d79db97d16a'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/mockups/obsidian-workspace.html
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-01/arch-epic-01/contract.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E01-REQ-12, E01-REQ-13, E01-REQ-14, INV-4, INV-6, OKR-2, OKR-5

**Problem:** Story 1.1 and 1.2 delivered cold-start setup, dual-pane editing, and atomic auto-save, but `#newBtn`, `#historyBtn`, and `#pathBtn` remain disabled with no `list_documents`/`read_document` IPC, no Quick-Open History modal, and no flush-before-switch document lifecycle.

**Approach:** Add `list_documents` and `read_document` Tauri commands in `src-tauri`, expose them in `src/ipc/client.ts`, build a keyboard-navigable Quick-Open History modal (`src/components/history-modal.ts`), and wire `#newBtn` (`Cmd/Ctrl+N`), `#historyBtn` (`Cmd/Ctrl+O`), and `#pathBtn` (`Cmd/Ctrl+,`) in `src/main.ts` so every document or folder transition flushes pending edits first.

## Boundaries & Constraints

**Always:**
- `INV-4`: Preserve `~/.markdown-cat/config.json` path validation and startup blocking modal; in-session path switch uses `validate_and_save_storage_dir` and updates `#statusStorageDir`.
- `INV-6`: Save and read only standard `.md` files inside the canonical `storage_dir` via `validate_doc_path`; `list_documents` scans only top-level non-hidden `.md` files sorted by `mtime_ms` descending.
- Flush pending edits (`await saveQueue.flush()`) before creating a new blank document, opening a history document, opening the path-switch modal (unless recovering from `SaveFailed`), or closing the window (`OKR-5`).
- Programmatic document loads (`New` or `Open`) must clear the CodeMirror undo stack (`resetValue`), not trigger `saveQueue.onEdit`, and never create 0-byte files on disk.
- Keep dual-pane rendering latency (`<= 30 ms`) and Story 1.2 atomic write protocol intact.

**Never:**
- Do not implement `/` syntax palette, word count, sync scroll, or multi-theme switcher (`epic-02`).
- Do not implement Windows `.exe`, `assets/` image copy, or PDF/HTML export (`epic-03`).
- Do not add external network requests or a manual Save button.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E01-REQ-12 | Topbar New with flush | Dirty doc, click `#newBtn` or press `Cmd/Ctrl+N` | Flushes prior `.md` to disk, allocates `YYYYMMDD-HHMMSS.md`, resets editor/undo-stack/preview, focuses editor without writing 0-byte file | If flush fails, abort switch and keep current dirty doc in memory |
| E01-REQ-13 | Quick-open history modal | Press `Cmd/Ctrl+O` or click `#historyBtn`; type query, `↓`/`Enter`, `Esc` | Lists top-level `.md` sorted `mtime_ms` desc; live-filters filenames (`textContent` safe, IME-safe); `Enter` runs `flush -> readDocument -> loadExistingDocument`; `Esc` closes & refocuses editor | Empty dir shows empty-state copy; 0 matches shows no-match + `清空搜索`; `listDocuments`/`readDocument` error stays inline in modal without unloading current doc |
| E01-REQ-14 | Path switch & close flush | Click `#pathBtn` or `Cmd/Ctrl+,` while dirty; or close window while dirty | Flushes pending edits in old dir *before* opening `pathModal`; on confirm, switches to new dir + fresh `BlankNew`; if `SaveFailed` (or pre-modal `flush()` fails), opens `pathModal` in recovery mode (`retryWithStorageDir`) | Unwritable new dir keeps modal open with error (`INV-4`); close flush failure blocks close until resolved or discarded |
| INV-6 | Path traversal / bad read | `read_document` with `../secret.md`, `.hidden.md`, dangling symlink, non-UTF-8, or missing `.md` | Host Core rejects traversal/symlinks before reading; `list_documents` skips dirs & escaping/dangling symlinks | Returns `INVALID_PATH`, `FILE_NOT_FOUND`, or `FILE_READ_FAILED` (non-UTF-8 / permission denied) |

</frozen-after-approval>

## Code Map

- `src-tauri/src/config.rs` -- Add `DocumentListItem`, `DocumentContent`, `list_documents_in` (mtime desc + filename tie-break, skipping dirs & dangling/escaping symlinks), `read_document_in` (accepts `full_path`, reuses `validate_doc_path` + `symlink_metadata`, maps `NotFound` -> `FILE_NOT_FOUND` and `InvalidData`/permission -> `FILE_READ_FAILED`), and unit tests.
- `src-tauri/src/commands.rs` & `src-tauri/src/lib.rs` -- Add `#[tauri::command] list_documents` and `read_document(path: String)` and register in `tauri::generate_handler![]`.
- `src/ipc/client.ts` -- Add `DocumentListItem`, `DocumentContent`, `listDocuments()`, and `readDocument(path)` to `HostIpcClient` and `ipcClient`.
- `src/components/history-modal.ts` -- New centered Quick-Open History modal (`open`, `close`, `isOpen`, `destroy`); `textContent`-only rendering; inline error banner (`listDocuments`/`readDocument`/`flush` failures); `mtime` desc + relative time (`diff <= 0` -> `刚刚`); `↑`/`↓`/`Enter`/`Esc` ignoring `event.isComposing` and empty lists; `scrollIntoView`; resets `selectedIndex = 0` on filter; discards stale `listDocuments` results; `close()` restores `editor.focus()`, while `destroy()` only tears down DOM & listeners.
- `src/editor/cm-editor.ts` -- Add `resetValue(content: string)` (rebuilds `EditorState` to clear `history()` undo stack without emitting `onChange`) alongside existing `setValue`.
- `src/workspace/save-queue.ts` -- Add `loadExistingDocument(fullPath: string, content: string)` to reset queue state (`clearDebounce()`, `latestContent`, `docGeneration`, `lastSavedGeneration`, `hasWrittenToDisk = true`, `needsExclusivePlacement = false`, `Saved`, `lastErrorMessage = null`, `emit()`).
- `src/styles/workspace.css` -- Enable `.menu-btn:not(:disabled)` hover/active states and add `.history-modal` / `.history-list` / inline error styles using `--mc-*` tokens.
- `src/main.ts` -- Enable `#newBtn`, `#historyBtn`, `#pathBtn` in `unlockWorkspace`; add `switchInProgress` lock (`try/finally` around async transitions); introduce `pathModalMode` (`"initial" | "switch" | "recovery"`) to branch `createPathModal` `onConfirmed` (`{ cancellable: true }` for `switch`); wire clicks and `(metaKey || ctrlKey) && !shiftKey && !altKey` shortcuts (`N`, `O`, `,`) guarded by `unlocked && !closeInProgress && !switchInProgress && !modal.isOpen() && !historyModal.isOpen()`; handle pre-switch `flush()`; clean up `keydown` listener & `historyModal.destroy()` in `destroy()`.
- `src/main.test.ts` -- Update `makeClient` mocks and add integration + UI modal tests for all I/O matrix cases and Story 1.1/1.2 regression.

## Tasks & Acceptance

**Execution:**
- [x] `src-tauri/src/config.rs`, `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs` -- Implement `list_documents` and `read_document` with Rust unit tests.
- [x] `src/ipc/client.ts`, `src/editor/cm-editor.ts`, `src/workspace/save-queue.ts` -- Add typed IPC methods, `resetValue(content)`, and `loadExistingDocument(fullPath, content)`.
- [x] `src/components/history-modal.ts`, `src/styles/workspace.css` -- Build Quick-Open History modal (`textContent` safe, inline error banner, IME-safe `↑`/`↓`/`Enter`/`Esc`, empty/no-match states, relative timestamps, `--mc-*` styling).
- [x] `src/main.ts` -- Enable topbar buttons, add `switchInProgress` lock, branch `createPathModal` via `pathModalMode`, wire guarded `Cmd/Ctrl+N/O/,` shortcuts, implement New/Open/PathSwitch lifecycle, and clean up in `destroy()`.
- [x] `src/main.test.ts` -- Add Vitest tests for New-with-flush, Quick-Open modal, Path Switch flush & recovery, and close flush.

**Acceptance Criteria:**
- E01-REQ-12: WHEN `#newBtn` or `Cmd/Ctrl+N` is triggered while dirty, the system shall flush pending edits to disk before focusing a new blank `YYYYMMDD-HHMMSS.md` document.
- E01-REQ-13: WHEN `#historyBtn` or `Cmd/Ctrl+O` is triggered, the system shall display active-folder `.md` files sorted by `mtime` descending with live search, keyboard navigation, and empty/no-match states.
- E01-REQ-14 (OKR-5): WHEN switching documents, changing storage path, or closing the window, the system shall flush pending edits before unloading.

## Implementation Notes

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`) — Verdict counts: high=0, medium=0, low=0, false=0, maybe-false=0

- Clean pass: no unmet requirements, broken invariants, or code defects found across `E01-REQ-12..14`, `INV-4`, `INV-6`, `OKR-2`, `OKR-5`, `contract.md`, `DESIGN.md`, and `EXPERIENCE.md`.

## Design Notes

- **Isolated editor resets on document switch**: `cm-editor.ts` `resetValue(content)` recreates `EditorState` to clear undo history and skip `onChange`, so `main.ts` calls `preview.renderNow(content)` and `editor.focus()` directly after `New`, `Open`, or `PathSwitch`.
- **Path switch pre-modal flush vs. recovery**: `path-modal.ts` persists `config.json` *before* invoking `onConfirmed`. `#pathBtn` / `Cmd/Ctrl+,` runs `await saveQueue.flush()` *before* opening `pathModal` when `saveQueue.getState() !== "SaveFailed"`. `main.ts` tracks `pathModalMode` (`"initial" | "switch" | "recovery"`): `switch` applies `storage_dir`, resets to `BlankNew` (`allocateBlankFilename` + `resetDocument` + `editor.resetValue("")` + `preview.renderNow("")` + `editor.focus()`, surfacing any `allocateBlankFilename` error), while `recovery` runs `retryWithStorageDir`. `switchInProgress` wraps async transitions in `try/finally` without holding the lock while `pathModal` awaits user input.
- **Open History sequence & same-doc no-op**: Selecting the current doc closes the modal without reloading cursor/undo state only when `item.full_path === saveQueue.getFullPath() && !saveQueue.needsFlush() && saveQueue.getState() !== "SaveFailed"` (treated as a cancel rather than a programmatic load). Otherwise `Open` runs `flush() -> readDocument() -> loadExistingDocument()`; if `flush()` returns `false`, `historyModal` shows an inline error and keeps the current dirty doc intact.

## Verification

**Commands:**
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust unit tests pass.
- `npm test` -- expected: all Vitest suites pass.
- `npm run build` -- expected: `tsc --noEmit` and `vite build` succeed with 0 errors.
