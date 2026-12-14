---
id: 2
type: story
title: "便携图片插入与 ./assets/ 本地预览"
parent: epic-03
covers:
  - E03-REQ-04
  - E03-REQ-05
  - E03-REQ-06
  - E03-REQ-07
  - E03-REQ-08
okrs: []
invariants:
  - INV-3
  - INV-6
context:
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/prd-epic-03/prd-epic-03.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/arch-epic-03.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/contract.md
after:
  - 1
refined: true
hitl: false
risk: medium
---

# 便携图片插入与 ./assets/ 本地预览

## Description

Authors insert PNG, JPG, JPEG, WebP, GIF, or SVG images up to `10 MiB` (`10,485,760 bytes`) via drag-drop, clipboard paste (auto-named with millisecond-granular `pasted-YYYYMMDD-HHMMSS-mmm.png`), or `/` command; the Host validates via bounded reads (magic bytes for raster images, strict allowlist XML sanitization for SVG), sanitizes filenames, and atomically/serially copies them to `<storage_dir>/assets/` (auto-numbering duplicates case-insensitively with a notice), inserts `./assets/<filename>`, and renders them safely under dynamically scoped `assetProtocol`.

## Requirements

- **E03-REQ-04 — Multi-entry image insertion:** WHEN an author drops one or more images (up to a bounded batch size limit), pastes clipboard image data (native bitmap stream or local image file; ignoring plain text/HTML-only paste), or picks the `/` image command while an active document and valid `storage_dir` exist, the EditorWorkspace shall trigger image insertion (assigning `pasted-YYYYMMDD-HHMMSS-mmm.png` for unnamed clipboard bitmaps to avoid rapid-paste collisions, and disabling/prompting if no workspace or active document is open).
- **E03-REQ-05 — Image format and size validation:** WHEN an author inserts an image, the Host shall pre-check file size and perform a bounded read (`<= 10,485,760 bytes`, `> 0 bytes`) accepting PNG, JPG, JPEG, WebP, GIF, or SVG: validating binary magic bytes for raster formats, and parsing SVG through a strict allowlist XML sanitizer/re-serializer (only static graphic elements, `#id` or safe raster `data:` URIs; rejecting `DOCTYPE`/external entities, `<script>`, `<foreignObject>`, `on*`, `<style>@import`, SMIL `href` animations, protocol-relative `//` or `http(s):`/`javascript:`/`data:image/svg+xml` URIs, excessive XML node/nesting complexity, and empty post-sanitization SVGs).
- **E03-REQ-06 — Invalid image rejection notice:** IF an inserted image is `0 bytes`, uses an unsupported/malformed format (including invalid UTF-8, XML complexity-limit violation, or empty post-sanitization SVG), exceeds `10 MiB`, or fails copy due to `<storage_dir>/assets/` I/O/permission errors, THEN the EditorWorkspace shall reject that image and display a notice (for multi-file drop, valid items are imported and rejected items are summarized in one notice).
- **E03-REQ-07 — Sibling assets copy and preview:** WHEN a valid image is inserted, the Host shall sanitize the filename using a safe-character allowlist (replacing spaces, `()`, `[]`, `#`, `?`, `%`, control/bidirectional chars, OS-illegal characters, trailing dots/spaces, and OS-reserved stem names like `CON` with `-`, collapsing dashes, falling back to `image` if stem becomes empty, and appending a magic-byte lowercase extension if missing) and copy it to `<storage_dir>/assets/` (all workspace documents reside flat at `<storage_dir>` root), insert `./assets/<sanitized_filename>`, and render it in preview via `<img>` (refreshing preview image caches whenever `storage_dir` changes).
- **E03-REQ-08 — Duplicate image auto-rename:** IF `./assets/<filename>` already exists during insertion (matched case-insensitively for Windows/macOS compatibility), THEN the Host shall serialize or atomically reserve collision checks and disk writes within `<storage_dir>/assets/`, incrementing a numeric suffix (`-1`, `-2`, …) until unique, keep all existing files, and display a notice.

## Invariants & Boundaries

- Binding invariants: `INV-3`, `INV-6`
- Must enforce `AD-12` (flat `<storage_dir>` document model with `assetProtocol` dynamically scoped strictly to the active `<storage_dir>/assets/` whenever `storage_dir` is initialized or changed, refreshing preview cache to prevent cross-workspace collisions) and `AD-14` (bounded read + non-zero size + raster magic-byte / allowlist SVG XML sanitization, safe-character & stem-reserved filename sanitization, and path-traversal guard).
- Preview and HTML export must render SVG via `<img>` tags rather than inline DOM `<svg>`.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-04 | Drop single/multi files (incl. batch limit), paste clipboard bitmap, or pick `/` image command (and test with no active doc) | All three paths copy image to `<storage_dir>/assets/` and insert `./assets/...`; clipboard assigns `pasted-YYYYMMDD-HHMMSS-mmm.png`; multi-drop imports valid items & summarizes failures; no-workspace state prompts cleanly | Unit / DOM test |
| E03-REQ-05, E03-REQ-06 | Insert `0 B` file, `.exe` disguised as `.png`, oversized `> 10 MiB` (`10,485,760 B`) file, XML-bomb/empty-after-strip SVG, read-only `assets/` I/O error, or valid SVG with `<script>`/`//evil.com`/SMIL `href` | Invalid/oversized/bomb/empty-SVG/I/O-error inputs are rejected with a user-visible rejection notice (bounded read prevents OOM); valid SVG with unsafe elements is allowlist-sanitized, imported, and rendered safely via `<img>` | Rust + UI negative & sanitization test |
| E03-REQ-07 | Insert `my (diagram).png`, `CON.png`, `###.png` (and test switching `storage_dir` with same-named assets) | Sanitized to `my-diagram.png`, `image.png` / stem-safe name; inserts `./assets/<sanitized>`, renders in `<img>` preview under updated `assetProtocol` scope with no stale cache from prior `storage_dir` | Integration / DOM test |
| E03-REQ-08 | Concurrently insert `Diagram.png` when `diagram.png` and `diagram-1.png` exist (or rapid multi-paste) | Serialized/atomic case-insensitive collision resolves to `diagram-2.png` (no overwrite), inserts `./assets/diagram-2.png`, displays rename notice | Rust + UI concurrency test |

Verify: Drop (single and mixed-validity batch), paste (unnamed bitmap), and `/` insert a valid PNG and allowlist-sanitized SVG (confirming `//`, SMIL, `<foreignObject>`, and `data:image/svg+xml` are stripped while empty-after-strip or XML-bomb SVGs are rejected), confirm `<storage_dir>/assets/` creation and `<img>` preview rendering (including cache refresh after `storage_dir` change), test `my (diagram).png` / `CON.png` / `###.png` sanitization and serialized case-insensitive `diagram-2.png` auto-rename notice, and test `0 B` / `> 10 MiB` / I/O error rejection.

## References

- parent — _bmad-output/initiative-markdown-cat/tickets/epic-03/epic-03.md, section Requirements
- contract — _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/contract.md, section 3. Host IPC Commands
- architecture — _bmad-output/initiative-markdown-cat/tickets/epic-03/arch-epic-03/arch-epic-03.md, section Invariants and decisions
