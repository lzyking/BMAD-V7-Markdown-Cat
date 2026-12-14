---
title: 'Story 3.3: 顶栏自包含 HTML 与浅色纸面 PDF 导出'
type: feature
ticket: '3'
created: '2026-12-14'
status: built
baseline_revision: '4d3267c758756dbe9b7191c5d0804ce309649060'
route: full
route_source: auto
risk: medium
review: 'quick'
review_source: 'pinned'
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/prd-epic-03/prd-epic-03.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/arch-epic-03.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/contract.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E03-REQ-09, E03-REQ-10, E03-REQ-11, E03-REQ-12, INV-3

**Problem:** Authors have no top-bar export flow to produce offline self-contained `.html` files or readable light-paper `.pdf` printouts from unsaved in-memory Markdown documents with validated `./assets/` images.

**Approach:** Add a top-bar Export menu (`HTML` / `PDF`), Host IPC commands (`export_html` with HTML allowlist sanitization, canonical `./assets/` containment, raster/SVG re-validation, Base64 inlining, and native save dialog; `check_assets_for_export` for PDF pre-flight), and a light-paper `@media print` printable view with image-decode fallback and consolidated non-blocking warnings.

## Boundaries & Constraints

**Always:**
- `INV-3`: Operate completely offline without initiating outbound network requests or mounting external `http(s)://` media in export DOMs.
- `AD-13`: Produce HTML-sanitized self-contained `.html` files (inline light CSS, Base64 `data:<mime>;base64,...` images) and light-paper `@media print` PDF output with `height: auto; overflow: visible` on root/scroll containers.
- `AD-14`: URL-decode and normalize relative asset refs strictly to `./assets/<single-filename>`, reject `../` / `%2e%2e` / backslashes / absolute / `file://` / symlinks, verify `canonicalize()` containment under `<storage_dir>/assets/`, and re-validate `<= 10 MiB`, raster magic bytes, and allowlist SVG sanitization on export.

**Never:**
- Never weaken `tauri.conf.json` CSP (`script-src`, `default-src`) or add heavy external PDF/headless-browser/base64 dependencies that bloat binary size.
- Never mount external `http(s)://` `<img src>` into the printable DOM or trigger `window.print()` before displaying consolidated asset warnings.
- Never block HTML or PDF export completion when referenced images are missing/invalid; degrade to alt/placeholder text with one consolidated warning.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|---|
| E03-REQ-09 | Top-bar HTML / PDF trigger | Click `导出` -> `HTML` (save or cancel) or rapid double-click `PDF` on unsaved edits | HTML opens native save dialog (`<stem>.html`); cancel aborts silently; PDF guards re-entry, runs pre-flight, shows warning before print | Displays error toast if `export_html` / `check_assets_for_export` fails |
| E03-REQ-10 | Self-contained HTML export | Live MD with `./assets/a.png`, `./assets/b.svg`, `<script>`, `<img src="https://...">`, `[doc](https://example.com)` | Inlines `data:image/png;base64,...` & `data:image/svg+xml;base64,...`, strips `<script>` & external media, keeps `[doc]` hyperlink, enforces inline memory budget | Skips unsafe/over-budget images with alt fallback and adds to issue list |
| E03-REQ-11 | Light-paper PDF export | Dark theme, multi-page MD with images/code/tables, `https://` img, broken/slow img | Mounts `@media screen`-hidden `.print-document`, strips external `<img>` before DOM insert, waits for decode/timeout, prints light paper, restores scroll | Falls back on `onerror`/zero-dimension/timeout; always unmounts via `afterprint` + `finally` |
| E03-REQ-12 | Missing/invalid asset warning | Missing, `0 B`, `> 10 MiB`, bad magic/SVG, symlink, `%2e%2e/x.png`, `http(s)://` img | Host skips reading/fetching and returns issue list; UI shows one consolidated non-blocking warning toast while completing HTML/PDF export | Never reads outside canonical `<storage_dir>/assets/` |

</frozen-after-approval>

## Code Map

- `src-tauri/src/error.rs` -- Add `EXPORT_FAILED` to `ErrorCode` (`contract.md` §1).
- `src-tauri/capabilities/default.json` -- Add `"dialog:allow-save"` permission alongside `"dialog:allow-open"`.
- `src-tauri/src/assets.rs` -- Make `is_valid_raster_magic`, `extract_extension`, `resolve_canonical_assets_dir` reusable (`pub(crate)`), and add `validate_and_load_export_asset` (URL-decode, single-filename `./assets/` check, symlink rejection, `canonicalize()` containment, `<= 10 MiB`, raster magic / `sanitize_svg`), HTML allowlist sanitizer, and stdlib Base64 encoder.
- `src-tauri/src/commands.rs` & `src-tauri/src/lib.rs` -- Add `ExportHtmlResult` DTO, `export_html` (`blocking_save_file` + atomic write), and `check_assets_for_export`; register both in `invoke_handler!`.
- `src/ipc/client.ts` -- Add `EXPORT_FAILED`, `ExportHtmlResult`, and `exportHtml` / `checkAssetsForExport` to `HostIpcClient` & `ipcClient`.
- `src/preview/markdown-preview.ts` -- Export `renderMarkdownForExport(markdown)` and `extractImageReferences(markdown)` using `singletonMarkdownIt` without `asset://` rewriting.
- `src/components/export-popover.ts` & `src/styles/workspace.css` -- Top-bar `导出` menu popover (`HTML`, `PDF`, keyboard nav, click-outside) modeled on `src/components/theme-popover.ts`, plus `@media print` light-paper stylesheet and `@media screen`-hidden `.print-document`.
- `src/main.ts` & `src/main.test.ts` -- Wire `#exportBtn` in `renderShell`, `exportInProgress` re-entry guard, HTML/PDF export handlers, printable DOM mount/image-decode-wait/unmount, consolidated warning toast, and Vitest tests.

## Tasks & Acceptance

**Execution:**
- [x] `src-tauri/src/error.rs`, `src-tauri/capabilities/default.json` -- Add `EXPORT_FAILED` error code and `dialog:allow-save` capability -- Align with `contract.md` §1 and native save dialog permissions.
- [x] `src-tauri/src/assets.rs` -- Implement stdlib Base64 encoder, strict `./assets/<filename>` URL-decoded canonical/symlink-rejecting asset validator/loader (`<= 10 MiB`, magic bytes, `sanitize_svg`), bounded inline memory budget, HTML allowlist sanitizer, self-contained HTML5 document builder, and Rust unit tests -- Satisfy `E03-REQ-10`, `E03-REQ-12`, and `AD-14`.
- [x] `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs` -- Implement `export_html` (native save dialog `<stem>.html`, atomic write) and `check_assets_for_export`, and register in `invoke_handler!` -- Satisfy `contract.md` §3.4–3.5 and `E03-REQ-09`.
- [x] `src/ipc/client.ts`, `src/preview/markdown-preview.ts` -- Add `EXPORT_FAILED`, `ExportHtmlResult`, `exportHtml`, `checkAssetsForExport`, and deterministic `renderMarkdownForExport` / `extractImageReferences` helpers -- Bridge live editor Markdown to Host export and PDF pre-flight.
- [x] `src/components/export-popover.ts`, `src/styles/workspace.css` -- Create top-bar Export menu popover (`HTML` / `PDF`) and add `.print-document` + `@media print` light-paper stylesheet (overriding `--mc-*` tokens, `height: auto; overflow: visible`, hiding app chrome) -- Satisfy `E03-REQ-09`, `E03-REQ-11`, and `AD-13`.
- [x] `src/main.ts`, `src/main.test.ts` -- Wire Export menu, re-entrant PDF guard, pre-flight warning toast before `window.print()`, offline-sanitized printable view with image decode/timeout fallback & clean unmount, and Vitest tests covering all I/O Matrix cases -- Satisfy `E03-REQ-09..12`.

**Acceptance Criteria:**
- E03-REQ-09: WHEN an author selects `HTML` from the top-bar `导出` menu, the Host shall open a native save dialog pre-filled with `<stem>.html` (aborting silently if cancelled) and export the active in-memory Markdown; WHEN selecting `PDF`, the UI shall guard against re-entry, run pre-flight checks, show any consolidated warning before `window.print()`, and restore state after printing.
- E03-REQ-10: WHEN exporting HTML, the Host shall sanitize raw HTML via allowlist (stripping `<script>`, `<iframe>`, `<object>`, `on*`, unsafe URIs, external media/stylesheets while keeping plain text links), re-validate `./assets/` images within a bounded memory budget, and inline valid images as `data:<mime>;base64,...`.
- E03-REQ-11: WHEN exporting PDF under any `ThemePreset`, the UI shall mount a `@media screen`-hidden printable view without external `http(s)://` `<img>` tags, wait for image decode with `onerror`/dimension/timeout fallbacks, apply light-paper `@media print` rules with unclipped multi-page layout, and cleanly unmount after print/cancel/error.
- E03-REQ-12: IF any referenced image is missing, `0 B`, `> 10 MiB`, invalid format, symlinked, outside canonical `<storage_dir>/assets/`, or external `http(s)://`, THEN the Host shall skip it, return the issue list, and the UI shall show one consolidated non-blocking warning while completing export.

## Implementation Notes

## Plan Change Log

## Review Triage Log

Pass 1 (`quick`): 1 high, 1 medium, 0 low, 0 false, 0 maybe-false.

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| `src/main.ts` (`handleExportPdf` mounts `html: true` rawHtml via `innerHTML` before stripping `<img>` and without sanitizing raw HTML) | high | patch | `renderMarkdownForExport` uses `html: true`, so `article.innerHTML = rawHtml` creates external `<img src="https://...">` during HTML parsing and leaves `<script>`/`<iframe>`/`<link>`/`on*` unstripped in `.print-document`. |
| `src/main.ts` & `src/preview/markdown-preview.ts` (`resolveLocalAssetForPrint` rejects `%20`/spaces/non-ASCII filenames accepted by `check_assets_for_export`) | medium | patch | `extractSafeRelativeAssetFilename` restricts to `[A-Za-z0-9._-]+`, whereas Rust `normalize_export_asset_ref` percent-decodes and allows spaces/non-ASCII filenames, causing silent `[图片不可用]` fallback with no warning. |

## Design Notes

- **HTML Export Pipeline (`assets.rs` + `markdown-preview.ts`)**: `renderMarkdownForExport` uses a `MarkdownIt` config with `html: true` (or passes raw HTML tokens through) and `resolveRelativeAsset` disabled so `./assets/<filename>` and raw HTML reach Rust `export_html`. Rust runs an allowlist HTML sanitizer (preserving `h1..h6, p, a, img, ul, ol, li, blockquote, pre, code, table, thead, tbody, tr, th, td, em, strong, del, hr, br, input[type=checkbox]`; stripping `<script>`, `<iframe>`, `<object>`, `<style>`, `<link>`, `on*`, `javascript:`/`data:text/html`, and external `http(s)://` `<img>`) while validating/inlining `./assets/` images up to a 32 MiB total inline Base64 budget.
- **PDF Printable View (`main.ts` + `workspace.css`)**: Rather than printing `#previewPane` directly (which holds `asset://` URLs and could be mid-rAF), PDF export synchronously renders `editor.getValue()` into a temporary `.print-document` container appended to `document.body`, strips/replaces any non-local/invalid/external `<img src>` with `[图片不可用: <alt>]` before DOM insertion, awaits `img.decode()` / `complete` with a 3000 ms timeout and zero-dimension check, calls `window.print()`, and removes `.print-document` on `afterprint` or in `finally` (restoring scroll).

## Verification

**Commands:**
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust tests pass (including new `assets::tests::*` for Base64, HTML sanitization, path containment, symlink rejection, and asset inlining).
- `npm test` -- expected: all Vitest tests pass (`src/main.test.ts` covering HTML/PDF export, re-entry guard, pre-flight warnings, dark-theme print DOM, and decode/timeout fallback).
- `npm run build` -- expected: `tsc --noEmit && vite build` succeeds.
