---
id: 3
type: story
title: "顶栏自包含 HTML 与浅色纸面 PDF 导出"
parent: epic-03
covers:
  - E03-REQ-09
  - E03-REQ-10
  - E03-REQ-11
  - E03-REQ-12
okrs: []
invariants:
  - INV-3
context:
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/prd-epic-03/prd-epic-03.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/arch-epic-03.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/contract.md
after:
  - 2
refined: true
hitl: false
risk: medium
---

# 顶栏自包含 HTML 与浅色纸面 PDF 导出

## Description

Authors click the top-bar Export menu to export the active editor's live in-memory document as a self-contained `.html` file (via native save dialog, deterministically rendered and HTML-sanitized from live Markdown with re-validated `./assets/` images Base64-inlined) or `.pdf` (pre-checking `./assets/` integrity, sanitizing/replacing non-local image refs before mounting a printable view, applying light-paper `@media print` styles, and invoking the system print / Save-as-PDF flow), with `EditorWorkspace` displaying a single consolidated non-blocking warning if any referenced image is missing, unreadable, invalid, external, or fails canonical path-containment checks.

## Requirements

- **E03-REQ-09 — Top-bar export trigger:** WHEN an author selects HTML from the top-bar export menu, the Host shall open a native save dialog pre-filled with `<stem>.html` (aborting silently if cancelled) and export the active editor's live in-memory Markdown content; WHEN selecting PDF, the EditorWorkspace shall guard against re-entrant export clicks, trigger Host-side pre-flight asset checks, display any consolidated warning before invoking the modal print dialog (so the warning is not occluded), and run the system print / Save-as-PDF flow on the live in-memory content.
- **E03-REQ-10 — Self-contained HTML export:** WHEN exporting HTML, the Host shall deterministically render the live Markdown (avoiding preview `asset://` URL mismatches), run an HTML allowlist sanitizer over any raw HTML in the Markdown (stripping `<script>`, `<iframe>`, `<object>`, `on*`, `javascript:`/`data:text/html`, and external media/stylesheet links while preserving plain Markdown text hyperlinks), re-validate `./assets/` files (`<= 10 MiB`, raster magic bytes, and allowlist SVG sanitization) within a bounded total inline asset memory budget, and inline valid images (PNG, JPG/JPEG, WebP, GIF, and `image/svg+xml`) as `data:<mime>;base64,...` into one self-contained `.html` file.
- **E03-REQ-11 — Light-paper PDF export:** WHEN exporting PDF under any ThemePreset (regardless of whether the editor is in source or preview mode), the EditorWorkspace shall mount a printable document view (hidden under `@media screen`), replace any non-local/invalid image references with offline alt/placeholders before DOM insertion (never mounting external `http(s)://` `<img src>`), wait for all rendered images to finish loading/decoding with explicit `onerror`, pixel-dimension, and timeout fallbacks, apply a light-paper `@media print` stylesheet (forcing light paper background and dark ink contrast across prose, code blocks, and tables, resetting root/scroll containers to `height: auto; overflow: visible` to prevent multi-page truncation, and hiding app chrome), and cleanly unmount the temporary printable view while restoring the prior editor mode and scroll position after printing completes, cancels, or errors.
- **E03-REQ-12 — Missing and invalid asset warning on export:** IF any referenced image during HTML export or PDF pre-flight check is missing, `0 bytes`, unreadable, exceeds `10 MiB`, malformed/unsupported format, fails strict path validation (URL-decoding and normalizing relative refs to `./assets/<single-filename>`, rejecting `../` or `%2e%2e`, backslashes, absolute/`file://` paths, and symlinks/junctions, and asserting `canonicalize()` resides strictly under `<storage_dir>/assets/`), or is an external `http(s)://` media URL, THEN the Host shall skip reading/fetching it and return the issue list, and the EditorWorkspace shall display a single consolidated non-blocking warning while allowing export/print completion with fallback alt/placeholder rendering.

## Invariants & Boundaries

- Binding invariants: `INV-3`
- Must enforce `AD-13` (HTML-sanitized self-contained export with Base64 `<img>` inlining & exact MIME types + `@media print` light-paper stylesheet) and `AD-14` (URL-decoded canonical path containment strictly within `<storage_dir>/assets/`, symlink rejection, and re-validation of `./assets/` files on export).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-09 | Click topbar `导出` -> `HTML` (save or cancel) or `PDF` (including rapid double-click) on unsaved in-memory edits | HTML opens native save dialog with `<stem>.html` (cancelling aborts cleanly); PDF prevents re-entry, runs pre-flight check, shows any warning before modal print, and triggers print flow | UI / DOM test |
| E03-REQ-10 | Export live markdown containing `./assets/diagram.png`, `./assets/arch.svg`, raw `<script>`/`<img src="https://...">`, plain `[doc](https://example.com)`, and `%2e%2e/secret.png` to HTML | Output `.html` inlines `data:image/png;base64,...` and `data:image/svg+xml;base64,...`, strips raw `<script>` & external media while preserving plain text hyperlink, skips encoded traversal with alt fallback, and triggers consolidated warning | Rust unit + UI test |
| E03-REQ-11 | Switch to any dark theme, test both source and preview modes on a multi-page document with images/code/tables, `https://` image, and broken/slow image, then trigger PDF export | Mounts `@media screen`-hidden printable view without issuing external `http(s)://` requests, handles decode/timeout fallback, `@media print` forces light paper & dark ink with `height: auto; overflow: visible`, and restores editor mode/scroll after print/cancel | CSS / DOM test |
| E03-REQ-12 | Reference missing/unreadable/malformed/`> 10 MiB` `./assets/` files, symlinked file, `%2e%2e` traversal, or external media URL and export HTML or PDF | `Host` skips unsafe/invalid files and returns issue list; `EditorWorkspace` displays one consolidated non-blocking warning while completing HTML export or proceeding to PDF print with alt/placeholder fallback | Rust + UI negative test |

Verify: Export unsaved live document with PNG, SVG, raw HTML `<script>`/`<img>`, plain text `https://` link, and encoded `../`/symlink refs to `.html` and confirm Base64 MIME inlining, raw-HTML sanitization, zero external media requests, and consolidated warning; switch to a dark theme in both source and preview modes on a multi-page document, trigger PDF export, and confirm zero outbound DOM image requests, decode/timeout fallback, light-paper print styles (prose/code/tables, unclipped multi-page layout), editor restoration after cancel, and consolidated warning for both HTML and PDF.

## References

- parent — _bmad-output/initiative-markdown-cat/tickets/epic-03/epic-03.md, section Requirements
- contract — _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/contract.md, section 3. Host IPC Commands
- architecture — _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/arch-epic-03.md, section Invariants and decisions
