---
title: 'Dual-pane live editor, auto-naming, and atomic auto-save'
type: feature
ticket: '2'
created: '2026-12-13'
status: built
baseline_revision: '777c61ca18beb159286aa08a9c0ba4edf9441d97'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/DESIGN.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/ux-system-markdown-cat/mockups/obsidian-workspace.html
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-01/arch-epic-01/arch-epic-01.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-01/arch-epic-01/contract.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E01-REQ-06, E01-REQ-07, E01-REQ-08, E01-REQ-09, E01-REQ-10, E01-REQ-11, INV-4, INV-5, INV-6, OKR-4, OKR-5

**Problem:** Story 1.1 delivered the cold-start shell and storage setup, leaving `#editorPane`, `#previewPane`, and `#resizer` as static placeholders with no live Markdown editing, split resizing, collision-safe first-write binding, or atomic disk persistence.

**Approach:** Mount a CodeMirror 6 editor and a singleton `markdown-it` (`html: false`, normalized URI allowlist, link-navigation guard, `scrollTop` preservation, `rAF` coalescing) previewer, add a 25%–75% divider persisted to `split_ratio` via serialized config writes, and wire a per-document serial 500 ms auto-save queue backed by Rust exclusive first-write + atomic temp-rename (`save_document`), `CloseRequested` flush/escape-hatch, and cancellable `path-modal` recovery.

## Boundaries & Constraints

**Always:**
- `INV-4`: Preserve `~/.markdown-cat/config.json` path validation and Story 1.1 startup modal behavior; serialize all `config.json` read-modify-atomic-write calls (`split_ratio` and recovery `storage_dir`) through one Host Core mutex, keeping `#[serde(flatten)]` unknown fields and `[0.25, 0.75]` clamping (fallback `0.5`).
- `INV-5`: Keep the single dual-pane workspace without extra splash, welcome, or sidebar windows; intercept preview `<a>` clicks so the WebView never navigates away.
- `INV-6`: Save created documents as `.md` files in `storage_dir` via unique same-dir hidden temp `.markdown-cat-tmp-<uuid>` -> `sync_all()` -> `rename` (exclusive non-overwriting placement on first write, resolving `-1`, `-2`, … and binding the resolved path).
- Keep `BlankNew` in memory on startup (and when cleared before first write) without creating 0-byte `.md` files; write 0 bytes only when an already-bound document is cleared.
- Serialize per-document writes with monotonic `docGeneration`; clear `已自动保存` on new edits and show `保存中…` -> `已自动保存` only when the completed generation matches the latest edit.

**Never:**
- Do not implement Topbar New (`Cmd/Ctrl+N`), Quick-Open History (`Cmd/Ctrl+O`), `list_documents`, `read_document`, or in-session Path Switch (`Cmd/Ctrl+,`) (`story 1.3`, ref `1.3`).
- Do not implement `/` syntax palette, word count, sync scroll, or multi-theme switcher (`epic-02`).
- Do not add external network requests, CDN fonts/icons, or a manual Save button.
- Do not trigger `E01-REQ-11` red badge when only `split_ratio` config persistence fails.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E01-REQ-06 / 07 | Divider drag, dblclick & bad config | Drag `< 0.25` / `> 0.75`, `dblclick`, non-finite `split_ratio`, or `config.json` write error | Clamps to `[0.25, 0.75]`, resets to `0.5`, persists `split_ratio` keeping `storage_dir` & extra fields | On config write failure, keep UI ratio & log; never trigger `E01-REQ-11` |
| E01-REQ-06 / 08 | XSS & link click | `<script>`, `onerror=`, `JaVaScRiPt:`, `vbscript:`, `data:text/html`, `file:`, click preview link | Escapes raw HTML (`html: false`), blocks non-allowlisted normalized URIs, never navigates WebView | Blocked links do not unload editor |
| E01-REQ-09 | First-write collision & binding | First write when `YYYYMMDD-HHMMSS-1.md` exists; 3 concurrent first writes on backend | Existing `-1.md` untouched; assigns `YYYYMMDD-HHMMSS.md`, `-2.md`, `-3.md`; UI binds resolved path for overwrites | Clean up temp/placeholder on failure; `DIR_NOT_FOUND` if dir missing |
| E01-REQ-10 | Debounce, clear, mid-save edit & close | Edit & clear before first write; pause 1 s; edit mid-save; clear bound file; close `< 500 ms` | Pre-save clear writes 0 files; debounce clears `已自动保存`; mid-save edit re-schedules; bound clear writes 0 bytes; close flushes | Block `CloseRequested` on flush error with explicit discard escape hatch |
| E01-REQ-11 | Write failure & recovery | `ENOSPC` / read-only dir; keep typing; open modal & cancel; confirm new dir with existing `.md` | Red badge shown; 500 ms retries continue; modal cancel keeps state; new dir resolves collision on doc filename, writes, then clears badge | Re-failure keeps red badge & memory |
| INV-6 | Path traversal / bad ext | `save_document` with `../evil.md` or `note.txt` | Host Core rejects before touching disk | Returns `INVALID_PATH` |

</frozen-after-approval>

## Code Map

- `package.json` -- Add `codemirror`, `@codemirror/lang-markdown`, `@codemirror/state`, `@codemirror/view`, `@codemirror/commands`, `markdown-it`, and `@types/markdown-it`.
- `src-tauri/src/config.rs` -- Add process-wide `Mutex<()>` around `config.json` read-modify-atomic-write (`update_split_ratio_at`, `validate_and_save_storage_dir_at`); add `save_document_in` (`.markdown-cat-tmp-<uuid>` -> `sync_all` -> `rename`, plus `is_first_write` exclusive `-1`/`-2`… collision resolution & cleanup).
- `src-tauri/src/commands.rs` -- Expose `#[tauri::command] update_split_ratio` and `save_document` (`path`, `content`, `is_first_write`); keep Story 1.1 commands intact.
- `src-tauri/src/lib.rs` -- Register `update_split_ratio` and `save_document` in `tauri::generate_handler!`.
- `src/ipc/client.ts` -- Add `SaveResult`, `updateSplitRatio(ratio)`, and `saveDocument(path, content, isFirstWrite)` to `HostIpcClient` & `ipcClient`.
- `src/components/path-modal.ts` -- Add optional `cancellable?: boolean` & `onCancel` recovery mode without altering Story 1.1 blocking startup behavior.
- `src/editor/cm-editor.ts` -- New CodeMirror 6 wrapper (`--mc-*` dark theme, line numbers, `docChanged`-only `updateListener`, `BlankNew` focus).
- `src/preview/markdown-preview.ts` -- New singleton `markdown-it` (`html: false`, normalized URI allowlist, link-click guard, `scrollTop` preservation, `rAF` coalescing).
- `src/workspace/save-queue.ts` -- New serial state machine (`BlankNew`/`Dirty`/`Saving`/`Saved`/`SaveFailed`/`Flushing`), 500 ms debounce, monotonic `docGeneration`, `isFirstWrite` path binding, and `CloseRequested` flush/discard guard.
- `src/workspace/split-resizer.ts` -- New `pointerdown`/`pointermove`/`pointerup`/`pointercancel` (`[0.25, 0.75]`) and `dblclick` (`0.5`) controller calling `updateSplitRatio`.
- `src/styles/workspace.css` -- Style `.cm-editor`, `.markdown-preview` (`max-width: 72ch`), `.resizer` hover/active states, and clickable `.save-pill.failed` badge using `--mc-*` tokens.
- `src/main.ts` -- Replace `#editorPane`/`#previewPane` placeholders, wire editor, previewer, resizer, save-queue, clickable failure badge -> cancellable `path-modal`, and Tauri `onCloseRequested` / `beforeunload` flush.
- `src/main.test.ts` -- Extend Vitest suite covering all I/O matrix cases and OKR-4/5; keep Story 1.1 tests passing.

## Tasks & Acceptance

**Execution:**
- [x] `package.json` -- Install CodeMirror 6 and `markdown-it` dependencies -- Provides offline editor and Markdown parser (`E01-REQ-06`, `E01-REQ-08`).
- [x] `src-tauri/src/config.rs`, `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs` -- Add `config.json` mutex serialization, `update_split_ratio`, and `save_document` (exclusive first-write `-1`/`-2`… + atomic temp-rename + canonical path check) with Rust unit tests -- Satisfies `E01-REQ-07`, `E01-REQ-09..11`, `INV-4`, `INV-6`.
- [x] `src/ipc/client.ts`, `src/components/path-modal.ts` -- Add typed `updateSplitRatio`/`saveDocument` IPC methods and cancellable recovery mode on `path-modal` -- Connects frontend to Host Core without altering Story 1.1 startup (`E01-REQ-07`, `E01-REQ-10`, `E01-REQ-11`, `INV-4`).
- [x] `src/editor/cm-editor.ts`, `src/preview/markdown-preview.ts`, `src/styles/workspace.css` -- Build CodeMirror 6 editor and singleton `markdown-it` previewer (`html: false`, normalized URI allowlist, click guard, `scrollTop` preservation, `rAF` coalescing) -- Delivers `<= 30 ms` safe live preview (`E01-REQ-06`, `E01-REQ-08`, `OKR-4`).
- [x] `src/workspace/split-resizer.ts`, `src/workspace/save-queue.ts`, `src/main.ts` -- Wire divider drag/reset, 500 ms serial `docGeneration` save queue, bound-path tracking, clickable failure recovery, and `CloseRequested` flush/discard escape hatch -- Completes Story 1.2 (`E01-REQ-06..11`, `INV-5`, `INV-6`, `OKR-5`).
- [x] `src/main.test.ts` -- Add Vitest tests for all I/O & edge-case matrix rows, 10k-char GFM render latency (`<= 30 ms`), and Story 1.1 regression -- Proves all ACs and OKRs.

**Acceptance Criteria:**
- E01-REQ-08 (OKR-4): WHEN `docChanged` triggers in a 10,000-char mixed GFM document, each executed `markdown-it` parse + preview DOM update shall complete within 30 ms while preserving `scrollTop`.
- E01-REQ-09: WHEN startup unlocks the workspace, Host Core shall assign `YYYYMMDD-HHMMSS.md` in memory without creating a 0-byte file and bind the exclusive first-write path for subsequent overwrites.
- E01-REQ-10 (OKR-5): WHEN editing pauses for 500 ms or window close is requested while dirty, Host Core shall atomically save via hidden temp file, `sync_all`, and `rename`, updating the topbar pill from `保存中…` to `已自动保存` only for the latest `docGeneration`.

## Implementation Notes

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`) — Verdict counts: high=1, medium=1, low=1, false=0, maybe-false=0

| Location | Verdict | Route | Evidence |
| --- | --- | --- | --- |
| `src-tauri/capabilities/default.json` & `src/main.ts` (`performWindowClose`) | `high` | `patch` | Verified in `src-tauri/gen/schemas/acl-manifests.json`: `core:window:default` omits `allow-destroy`, so `getCurrentWindow().destroy()` is rejected by Tauri ACL at runtime and traps the window open after `event.preventDefault()`. |
| `src/main.ts` (`handleCloseRequested`) | `medium` | `patch` | Verified in `src/main.ts`: `handleCloseRequested` lacks an in-flight guard, allowing a second close click during `flush()` or `confirmDiscard()` to re-enter and append a duplicate `#discardScrim`. |
| `src/editor/cm-editor.ts` & `src/styles/workspace.css` | `low` | `patch` | Verified in `cm-editor.ts` (`.cm-activeLine`) and `workspace.css` (`.save-pill.failed`): hardcoded `rgba(...)` bypasses `--mc-*` CSS custom properties required by `DESIGN.md` for E02 theming. |

## Design Notes

- **Config field naming**: Keep `split_ratio` in `config.json` and Tauri IPC per `arch-epic-01/contract.md` and Story 1.1 `StorageConfig`; `#splitRatio` in `src/main.ts` is only the DOM element ID.
- **Exclusive first-write without 0-byte orphans**: Write & `sync_all()` `.markdown-cat-tmp-<uuid>` first, then under a Host Core naming mutex probe `candidate` (`-1`, `-2`, …) with `hard_link` (or `create_new` + `rename` with error-path `remove_file` cleanup) so existing `.md` files are never overwritten and failed writes leave no 0-byte `.md`.

## Verification

**Commands:**
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust unit tests pass (existing 7 + `config.json` mutex, `update_split_ratio`, 3x concurrent first-write `-1`/`-2`/`-3`, atomic save, read-only/ENOSPC failure, `INVALID_PATH`).
- `npm test` -- expected: all Vitest suites pass including 10k-char GFM benchmark (`<= 30 ms`), XSS/link guard, divider clamp/reset, debounce/close-flush queue, and failure recovery.
- `npm run build` -- expected: `tsc --noEmit` and `vite build` succeed with 0 errors.

**Manual checks (if no CLI):**
- Run `npm run tauri dev`: verify no 0-byte file on launch, `<= 30 ms` live preview, divider drag/double-click persistence, `.md` on disk after 1 s, and `chmod 555` recovery + close-discard flow.