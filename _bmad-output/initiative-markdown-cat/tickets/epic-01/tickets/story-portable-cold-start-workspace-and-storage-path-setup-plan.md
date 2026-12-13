---
title: 'Portable cold-start workspace and storage path setup'
type: feature
ticket: '1'
created: '2026-12-13'
status: built
baseline_revision: 'c41e9b5bc42b0d2ac4244b4e3142d0070f65001a'
route: full
route_source: auto
risk: high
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

**Traces:** E01-REQ-01, E01-REQ-02, E01-REQ-03, E01-REQ-04, E01-REQ-05, INV-1, INV-2, INV-3, INV-4, INV-5, OKR-1, OKR-2, OKR-3

**Problem:** The repository has no application source yet; restricted macOS users need a portable, offline Tauri v2 + TypeScript workspace shell that launches directly into the dual-pane UI in <= 1 s (<= 20 MB `.app`) and enforces a valid writable storage folder in `~/.markdown-cat/config.json`.

**Approach:** Scaffold the Vite + TypeScript frontend (`--mc-*` Obsidian Studio shell + blocking path modal) and Rust Tauri v2 Host Core (`init_workspace`, `validate_and_save_storage_dir`, `pick_storage_dir`, `allocate_blank_filename`) with size-optimized Release settings and cold-start telemetry.

## Boundaries & Constraints

**Always:**
- `INV-1`: Deliver as a single portable `.app` executable requiring no installer or admin privileges.
- `INV-2`: Never write to Windows Registry or OS-protected system directories; persist config strictly in `~/.markdown-cat/config.json`.
- `INV-3`: Operate 100% offline with `default-src 'self'` CSP, zero outbound network requests, and system native font stacks only.
- `INV-4`: Block editing on startup whenever `~/.markdown-cat/config.json` is missing, malformed, or points to a missing/unwritable directory.
- `INV-5`: Open directly into the single dual-pane workspace without any splash screen or welcome window.
- Preserve unknown JSON fields in `~/.markdown-cat/config.json` via `#[serde(flatten)]` (`epic-02` / `epic-03` compatibility) and keep `split_ratio` clamped to `[0.25, 0.75]`.

**Never:**
- Do not implement CodeMirror 6 editing, `markdown-it` live preview, divider dragging, or debounced atomic file auto-save (`story 1.2`).
- Do not implement Topbar New (`Cmd/Ctrl+N`), Quick-Open History (`Cmd/Ctrl+O`), or in-session Storage Path switching (`Cmd/Ctrl+,`) (`story 1.3`).
- Do not add external CDN fonts/icons, Node.js FS imports in `src/`, or silent creation of non-default missing directories.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E01-REQ-03 | Fresh launch (no config) | `~/.markdown-cat/config.json` absent | `init_workspace` returns `is_dir_valid: false`, `default_dir: ~/Documents/MarkdownCat`; modal opens pre-filled | No error; blocks editing until saved |
| E01-REQ-04 | Deleted configured folder | `config.json` points to non-existent dir | `init_workspace` returns `is_dir_valid: false`, `validation_error.code: DIR_NOT_FOUND`; blocking modal opens | Modal blocks workspace; preserves other config fields on re-save |
| E01-REQ-05 | Read-only folder selected | `validate_and_save_storage_dir` on `0o555` dir | Write-delete probe fails; `DIR_NOT_WRITABLE` returned; modal displays permission error and stays open | Does not overwrite `config.json` |
| E01-REQ-03 | Confirm default folder | `~/Documents/MarkdownCat` missing, user confirms | Host Core creates default dir, probes write access, atomically writes `config.json` (preserving unknown fields), closes modal | On create/write failure, returns `DIR_NOT_WRITABLE` or `CONFIG_WRITE_FAILED` |
| INV-4 | Corrupted `config.json` | Malformed JSON in `~/.markdown-cat/config.json` | `init_workspace` returns `is_dir_valid: false` and `CONFIG_READ_FAILED`; blocking modal opens | Prompts user to re-select valid folder |
| E01-REQ-02 | Cold-start & blank naming | Valid `config.json` + writable `storage_dir` | Main window opens directly in <= 1 s; `allocate_blank_filename` returns `YYYYMMDD-HHMMSS.md` (with `-1` on collision) in memory only | No 0-byte file written to disk |

</frozen-after-approval>

## Code Map

- `package.json` -- Root npm manifest (Vite, TypeScript, `@tauri-apps/api`, `@tauri-apps/plugin-dialog`, build/test scripts).
- `tsconfig.json` & `vite.config.ts` -- Strict TS config and Vite bundler outputting static `dist/` for offline Tauri bundling.
- `index.html` -- Minimal offline HTML shell loading `/src/main.ts`.
- `src/styles/tokens.css` & `src/styles/workspace.css` -- Obsidian Studio `--mc-*` CSS tokens, 34px topbar / dual-pane / 24px statusbar layout, and blocking path modal styles.
- `src/ipc/client.ts` -- Typed Tauri `invoke` wrapper matching `contract.md` DTOs and `AppError`.
- `src/components/path-modal.ts` -- Blocking storage path modal (native picker + error display + confirm).
- `src/main.ts` -- Startup orchestration: calls `init_workspace`, unlocks workspace or opens modal, records UI-ready telemetry.
- `src-tauri/Cargo.toml` -- Rust dependencies (`tauri` 2.x, `tauri-plugin-dialog` 2.x, `serde`, `serde_json`, `chrono`, `uuid`) and Release size profile (`opt-level = "z"`, `lto = true`, `codegen-units = 1`, `strip = true`).
- `src-tauri/tauri.conf.json` & `src-tauri/capabilities/default.json` -- Window config (no splash, immediate show), offline CSP (`default-src 'self'`), and dialog capability.
- `src-tauri/src/error.rs` -- `AppError` & `ErrorCode` enum serialized as `{ code, message }`.
- `src-tauri/src/config.rs` -- `StorageConfig` (`#[serde(flatten)] extra`), atomic config write (`tmp -> sync_all -> rename`), default path expansion, write-probe validation.
- `src-tauri/src/commands.rs` -- `init_workspace`, `validate_and_save_storage_dir`, `pick_storage_dir`, `allocate_blank_filename`, and `report_ui_ready` telemetry.
- `src-tauri/src/lib.rs` & `src-tauri/src/main.rs` -- Tauri builder, `Instant` T0 cold-start timer, plugin & command registration.

## Tasks & Acceptance

**Execution:**
- [x] `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html` -- Initialize Vite + TypeScript + Tauri v2 frontend tooling and offline build scripts -- Establishes zero-network bundle pipeline (`E01-REQ-01`, `INV-3`).
- [x] `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, `src-tauri/build.rs`, `src-tauri/icons/` -- Configure Tauri v2 crate, macOS bundle, `default-src 'self'` CSP, and Release size optimization (`opt-level = "z"`, `lto = true`, `strip = true`) -- Ensures <= 20 MB offline `.app` (`E01-REQ-01`, `OKR-1`, `OKR-3`).
- [x] `src-tauri/src/error.rs` & `src-tauri/src/config.rs` -- Implement `AppError`, `StorageConfig` with `#[serde(flatten)]` unknown-field preservation, `~/Documents/MarkdownCat` default resolution, write-delete probe, atomic config persistence, and Rust unit tests for all I/O matrix cases -- Satisfies `E01-REQ-03`, `E01-REQ-04`, `E01-REQ-05`, `INV-2`, `INV-4`.
- [x] `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/main.rs` -- Implement T0 cold-start timer, `init_workspace`, `validate_and_save_storage_dir`, `pick_storage_dir`, `allocate_blank_filename`, and `report_ui_ready` -- Satisfies `E01-REQ-02`, `E01-REQ-03`, `E01-REQ-04`, `E01-REQ-05`, `OKR-2`.
- [x] `src/styles/tokens.css`, `src/styles/workspace.css`, `src/ipc/client.ts`, `src/components/path-modal.ts`, `src/main.ts` -- Build Obsidian Studio `--mc-*` dual-pane shell, blocking path modal, startup IPC flow, and frontend tests -- Satisfies `E01-REQ-02`, `E01-REQ-04`, `E01-REQ-05`, `INV-3`, `INV-5`.

**Acceptance Criteria:**
- E01-REQ-01: WHEN `cargo tauri build` completes Release packaging, the macOS `.app` bundle shall be <= 20 MB and enforce `default-src 'self'` CSP with zero outbound network requests.
- E01-REQ-02: WHEN the `.app` launches on macOS, Host Core and Workspace UI shall render the dual-pane shell without a splash screen and report UI-ready telemetry in <= 1000 ms.
- E01-REQ-03: WHEN `~/.markdown-cat/config.json` is written or updated, Host Core shall store `~/Documents/MarkdownCat` as default and preserve any unknown JSON fields verbatim.
- E01-REQ-04: IF `~/.markdown-cat/config.json` is missing, malformed, or points to a non-existent folder, THEN Workspace UI shall display the blocking path modal and prevent editing until a valid folder is saved.
- E01-REQ-05: IF the user selects an unwritable folder, THEN the path modal shall display the permission error message and remain open without modifying `config.json`.

## Implementation Notes

## Plan Change Log

## Review Triage Log

- **Pass 1 (`quick`)**: `high=0, medium=0, low=0, false=0, maybe-false=0` — Quick reviewer inspected the full diff against the plan, `contract.md`, `arch-epic-01.md`, `arch-spine-markdown-cat.md`, `DESIGN.md`, and `EXPERIENCE.md`; no findings reported.

## Design Notes

- **Testability via path injection**: `config.rs` separates pure functions taking `config_path: &Path` and `home_dir: &Path` from Tauri `#[tauri::command]` wrappers, enabling deterministic `cargo test` runs inside `tempfile::TempDir` without touching real `~/.markdown-cat/config.json`.
- **Cold-start measurement**: `main.rs` captures `std::time::Instant::now()` before `tauri::Builder` runs and passes it via managed state; `src/main.ts` invokes `report_ui_ready` after initial DOM mount and `init_workspace` resolution, printing `[telemetry] cold_start_ms=<n>` to stdout/stderr.
- **No-op placeholder panes**: Left and right panes render the exact `--mc-*` structural containers (`#editorPane`, `#resizer`, `#previewPane`) and topbar/statusbar slots so Story 1.2 can mount CodeMirror 6 and `markdown-it` without layout rework.

## Verification

**Commands:**
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust unit & integration tests (missing config, deleted dir, read-only dir probe, unknown-field preservation, filename collision) pass with 0 failures.
- `npm run build` -- expected: TypeScript check (`tsc --noEmit`) and Vite production bundle succeed with 0 errors.
- `npx tauri build --bundles app` -- expected: Release `.app` builds cleanly and `du -sm src-tauri/target/release/bundle/macos/*.app` reports <= 20 MB.

**Manual checks (if no CLI):**
- Launch the built `.app` without `~/.markdown-cat/config.json`: verify no splash screen, blocking modal opens pre-filled with `~/Documents/MarkdownCat`, read-only folder triggers error and stays open, confirming default folder writes `config.json` and unlocks workspace in <= 1 s.
