---
title: 'Story 3.2: 便携图片插入与 ./assets/ 本地预览'
type: feature
ticket: '2'
created: '2026-12-14'
status: built
baseline_revision: 'c3a65c65d9158450daccb735fd2e0d448e043974'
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

**Traces:** E03-REQ-04, E03-REQ-05, E03-REQ-06, E03-REQ-07, E03-REQ-08, INV-3, INV-6

**Problem:** Authors cannot insert local or clipboard images into Markdown documents, copy them portably into `<storage_dir>/assets/`, or preview `./assets/<filename>` images offline under Tauri's strict CSP.

**Approach:** Add bounded-read image validation (magic bytes for raster formats and allowlist XML sanitization for SVG), safe filename & serialized case-insensitive duplicate handling in `<storage_dir>/assets/`, dynamic `assetProtocol` directory scoping, and multi-entry UI insertion (drag-drop, clipboard paste, `/` command) with `<img>` preview rendering and non-blocking toast notices.

## Boundaries & Constraints

**Always:**
- `INV-3`: Operate completely offline without outbound network requests or remote image loading.
- `INV-6`: Insert standard relative Markdown links (`![alt](./assets/<filename>)`) into `.md` documents at `<storage_dir>` root.
- `AD-12`: Scope `assetProtocol` strictly to the active `<storage_dir>/assets/` directory whenever `storage_dir` is initialized, changed, or receives an image, and refresh preview image caches on `storage_dir` change.
- `AD-14`: Enforce bounded read (`> 0` and `<= 10,485,760` bytes), raster magic-byte verification, strict allowlist SVG XML sanitization/re-serialization, safe-character & OS-reserved-stem filename sanitization, and path-traversal guards.
- Render all preview images (including SVG) via `<img>` tags rather than inline DOM `<svg>`.

**Never:**
- Never implement Story 3.3 (`export_html`, `check_assets_for_export`, top-bar Export menu, or PDF print stylesheets).
- Never enable wildcard/global `assetProtocol` scopes or weaken `script-src` / `default-src` CSP directives.
- Never silently overwrite existing files in `<storage_dir>/assets/` on case-insensitive or concurrent name collisions.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|---|
| E03-REQ-04 | Multi-entry image insertion | Drag-drop batch (bounded limit), clipboard bitmap (`pasted-YYYYMMDD-HHMMSS-mmm.png`), or `/` image command with active doc | Copies valid image(s) to `<storage_dir>/assets/` and inserts `![alt](./assets/<filename>)`; ignores plain-text/HTML-only paste | Prompts cleanly if no active workspace/doc; summarizes batch failures in one toast |
| E03-REQ-05 | Valid raster & sanitized SVG | PNG/JPG/JPEG/WebP/GIF (`<= 10 MiB`) with valid magic bytes, or SVG containing `<script>`, `<foreignObject>`, `on*`, `//evil.com`, SMIL `href` | Raster passes; SVG is allowlist-sanitized and re-serialized, then rendered via `<img>` | Rejects `DOCTYPE`/entity declarations or XML complexity overflow |
| E03-REQ-06 | Invalid / oversized / I/O error | `0 B` file, `.exe` renamed to `.png`, `> 10,485,760 B` file, empty-after-strip SVG, or read-only `assets/` | Rejects insertion without creating `0 B` or corrupt files in `assets/` | Returns `UNSUPPORTED_IMAGE_FORMAT`, `IMAGE_TOO_LARGE`, or `FILE_WRITE_FAILED` and shows toast |
| E03-REQ-07 | Filename sanitization & scope refresh | `my (diagram).png`, `CON.png`, `###.png`, or switching `storage_dir` with same-named assets | Sanitized to `my-diagram.png`, `image.png` / safe stem; `<img>` renders under updated `assetProtocol` scope without stale cache | Path traversal (`../`) stripped/rejected |
| E03-REQ-08 | Case-insensitive duplicate rename | Concurrent/rapid insert of `Diagram.png` when `diagram.png` and `diagram-1.png` exist | Serialized collision check resolves to `diagram-2.png`, keeps existing files, inserts `./assets/diagram-2.png` | Shows non-blocking rename notice toast |

</frozen-after-approval>

## Code Map

- `src-tauri/Cargo.toml` -- Enable `tauri` `protocol-asset` feature and add `roxmltree` for safe zero-DTD SVG XML parsing.
- `src-tauri/tauri.conf.json` -- Enable `app.security.assetProtocol` (`enable: true`, `scope: []`) and extend `csp` `img-src` with `asset: http://asset.localhost https://asset.localhost`.
- `src-tauri/src/error.rs` -- Add `UNSUPPORTED_IMAGE_FORMAT` and `IMAGE_TOO_LARGE` to `ErrorCode` (`contract.md` §1).
- `src-tauri/src/assets.rs` -- New module: bounded read (`10 MiB`), raster magic-byte check, allowlist SVG XML sanitizer/re-serializer, filename sanitizer (allowlist + OS-reserved stem guard), serialized case-insensitive collision resolver, atomic temp+rename write, and unit tests.
- `src-tauri/src/commands.rs` & `src-tauri/src/lib.rs` -- Add `import_image_from_path`, `import_image_from_bytes`, `pick_image_file`, update `asset_protocol_scope().allow_directory(..., true)` on `init_workspace` / `validate_and_save_storage_dir` / image imports, and register commands in `invoke_handler!`.
- `src/ipc/client.ts` -- Add `UNSUPPORTED_IMAGE_FORMAT`, `IMAGE_TOO_LARGE`, `ImportImageResult`, and `importImageFromPath` / `importImageFromBytes` / `pickImageFile` to `HostIpcClient` & `ipcClient`.
- `src/workspace/slash-commands.ts` -- Add `image` command (`id: "image"`) to `SLASH_COMMANDS`.
- `src/editor/cm-editor.ts` -- Add `onDropFiles` / `onPasteImage` callbacks via `EditorView.domEventHandlers({ drop, paste })` while preserving `onSlashKey` and `onUpdate`.
- `src/preview/markdown-preview.ts` -- Resolve relative `./assets/<filename>` `<img>` `src` via `convertFileSrc` + workspace `cacheEpoch` in `renderNow` / image rule while keeping `html: false` and `isSafeUri`.
- `src/components/toast.ts` & `src/styles/` -- New lightweight non-blocking toast notice component for rename/rejection/batch summaries.
- `src/main.ts` & `src/main.test.ts` -- Wire drop, paste, and `/` image command (`pasted-YYYYMMDD-HHMMSS-mmm.png`, bounded batch drop, `storage_dir` change cache refresh, and DOM/integration tests).

## Tasks & Acceptance

**Execution:**
- [x] `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/src/error.rs` -- Enable `protocol-asset`, configure `assetProtocol` + `img-src` CSP, and add `UNSUPPORTED_IMAGE_FORMAT` / `IMAGE_TOO_LARGE` error codes -- Establish secure offline asset protocol and contract error codes.
- [x] `src-tauri/src/assets.rs` -- Implement bounded read, raster magic-byte validation, strict allowlist SVG XML sanitizer/re-serializer, safe-character & reserved-stem filename sanitization, serialized case-insensitive duplicate auto-rename, atomic write, and comprehensive Rust unit tests -- Satisfy `E03-REQ-05`, `E03-REQ-06`, `E03-REQ-07`, `E03-REQ-08`, and `AD-14`.
- [x] `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs` -- Implement `import_image_from_path`, `import_image_from_bytes`, and `pick_image_file` with dynamic `asset_protocol_scope().allow_directory(storage_dir.join("assets"), true)` on workspace init/switch/import -- Satisfy `contract.md` §3 and `AD-12`.
- [x] `src/ipc/client.ts`, `src/workspace/slash-commands.ts`, `src/editor/cm-editor.ts` -- Extend IPC client, add `/` image command, and wire CM6 `drop` / `paste` DOM event handlers -- Satisfy `E03-REQ-04`.
- [x] `src/preview/markdown-preview.ts`, `src/components/toast.ts`, `src/main.ts`, `src/main.test.ts` -- Rewrite `./assets/<filename>` to scoped `convertFileSrc` URLs with `storage_dir` cache-busting epoch, add non-blocking toast notices, wire multi-entry insertion flows, and add Vitest tests covering all matrix rows -- Satisfy `E03-REQ-04..08` and `AD-12`.

**Acceptance Criteria:**
- E03-REQ-04: WHEN an author drops image file(s), pastes clipboard image data, or picks the `/` image command with an active document, the EditorWorkspace shall import valid images and insert `![alt](./assets/<filename>)` (or prompt cleanly when no workspace/doc is open).
- E03-REQ-05 / E03-REQ-06: WHEN an image is invalid (`0 B`, bad magic bytes, unsafe/empty/bomb SVG, `> 10 MiB`, or `assets/` I/O error), the Host shall reject it without writing corrupt files and the UI shall show a non-blocking notice.
- E03-REQ-07 / E03-REQ-08: WHEN a valid image is imported, the Host shall sanitize its filename, resolve case-insensitive duplicates via `-1`/`-2` suffix under a serialized lock, scope `assetProtocol` to `<storage_dir>/assets/`, and render it via `<img>` with cache refresh on `storage_dir` change.

## Implementation Notes

## Plan Change Log

## Review Triage Log

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| `src/main.ts` (`Tauri 2 native onDragDropEvent missing`) | high | patch | Tauri 2 defaults `dragDropEnabled: true` and emits `onDragDropEvent` (`paths`) instead of WebView DOM `drop`, so OS file drops would not reach `importImageFromPath`. |
| `src/main.ts` (`recovery mode skips preview.renderNow`) | medium | patch | Switching `storage_dir` in `recovery` mode increments `assetCacheEpoch` without calling `preview?.renderNow(editor.getValue())`, leaving stale `<img>` URLs in preview. |
| `src/main.ts` (`dropped image.png renamed to pasted-...`) | medium | patch | `fromClipboard \|\| !file.name \|\| /^image\..../` renames non-clipboard dropped `image.png` files to `pasted-...` instead of preserving `image.png`. |

## Design Notes

- **SVG Allowlist Sanitizer (`assets.rs`)**: Reject `<!DOCTYPE` / `<!ENTITY` before parsing with `roxmltree::ParsingOptions { allow_dtd: false, .. }`. Enforce node count (`<= 2048`) and nesting depth (`<= 32`). Allow only static graphic elements (`svg`, `g`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `defs`, `linearGradient`, `radialGradient`, `stop`, `clipPath`, `mask`, `pattern`, `title`, `desc`, `tspan`, `text`, `use`) and safe geometry/presentation attributes; strip `on*`, `<script>`, `<foreignObject>`, `<style>` containing `@import`/`url(http`, SMIL animation elements (`animate*`, `set`), and any `href`/`xlink:href` not starting with `#` or `data:image/(png|jpeg|jpg|gif|webp);base64,`. Reject if output has no graphic elements.
- **Asset Cache Refresh (`markdown-preview.ts`)**: Pass `getAssetUrl(relPath)` or `{ storageDir, cacheEpoch }` into preview options; increment `cacheEpoch` whenever `storage_dir` initializes or switches so `<img>` URLs append `?v=<cacheEpoch>` and never serve stale cached images from a prior workspace.

## Verification

**Commands:**
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust tests pass (including `assets::tests::*` for magic bytes, SVG sanitization, filename sanitization, and concurrent case-insensitive rename).
- `npm test` -- expected: all Vitest tests pass (`src/main.test.ts`).
- `npm run build` -- expected: `tsc --noEmit && vite build` succeeds.
