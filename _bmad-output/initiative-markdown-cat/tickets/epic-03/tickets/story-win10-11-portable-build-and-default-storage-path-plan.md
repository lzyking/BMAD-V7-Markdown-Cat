---
title: 'Story 3.1: Win10/11 绿色单文件适配与默认路径初始化'
type: feature
ticket: '1'
created: '2026-12-14'
status: built
baseline_revision: 'd44673ee20e177d5dd6eeb5948618fc59c8c3a43'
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
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E03-REQ-01, E03-REQ-02, E03-REQ-03, E03-REQ-13, E03-REQ-14, OKR-1, OKR-3, INV-1, INV-2, INV-3, INV-4

**Problem:** The current Tauri build and tests are macOS-centric: `config.rs` tests fail to compile on Windows due to Unix-only `PermissionsExt`, Windows `fs::canonicalize` produces `\\?\` UNC prefixes, there is no pre-window WebView2 Runtime offline guard on Windows 10/11, and there is no automated `--no-bundle` size verification (`<= 20 MB`).

**Approach:** Add a zero-network, read-only Windows WebView2 startup guard with native `MessageBoxW` fallback, normalize Windows canonical paths and cross-platform config tests, configure Windows portable icon/build scripts and a `<= 20 MB` size gate, and add a cross-platform CI workflow.

## Boundaries & Constraints

**Always:**
- `INV-1`: Execute as a single portable executable (`--no-bundle`) without an installer or administrator privileges.
- `INV-2`: Zero writes to the Windows Registry or OS-protected system directories (`AD-11`).
- `INV-3`: Operate completely offline without initiating outbound network requests.
- `INV-4`: Prompt for a new writable folder and persist it to `<home>/.markdown-cat/config.json` when the active storage folder is missing or invalid.

**Never:**
- Never bundle the 150 MB+ WebView2 Fixed Runtime or download WebView2 over the network.
- Never write to the Windows Registry (WebView2 detection must be strictly read-only).
- Never modify `StorageConfig` JSON schema (`version`, `storage_dir`, `split_ratio`, `extra`) or `save_document_in` exFAT/FAT32 fallback.
- Never implement Story 3.2 image insertion (`E03-REQ-04..08`) or Story 3.3 HTML/PDF export (`E03-REQ-09..12`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|---|
| E03-REQ-01 | Windows portable startup | Double-click `--no-bundle` `.exe` without admin rights | App launches workspace with zero Registry writes | No error expected |
| E03-REQ-02 | Missing/invalid config on Windows | `USERPROFILE=C:\Users\Alice`, missing `config.json` | `init_workspace` returns `default_dir = C:\Users\Alice\Documents\MarkdownCat` without `\\?\` prefix; modal pre-fills it | `DIR_NOT_WRITABLE` / `DIR_NOT_FOUND` shown inline in modal |
| E03-REQ-03 | Missing WebView2 Runtime on Win10 | Simulated absent WebView2 version in probe | `ensure_webview2_available` returns offline notice; Win32 `MessageBoxW` displays notice and process exits cleanly without network calls | Returns `Err(WebView2MissingNotice)` and exits before `tauri::Builder::run` |
| E03-REQ-14 | Portable binary size gate | `tauri build --no-bundle` output binary | Size check passes when `.exe` / `.app` binary is `<= 20 MB` (`20971520` bytes) | Script exits non-zero with actual vs limit byte count if `> 20 MB` |

</frozen-after-approval>

## Code Map

- `src-tauri/Cargo.toml` -- Add `[target.'cfg(windows)'.dependencies] windows-sys` (Win32 `MessageBoxW` + read-only `RegOpenKeyExW`/`RegQueryValueExW`); preserve `[profile.release]` size settings.
- `src-tauri/src/windows_guard.rs` -- New module: platform-agnostic `WebView2Probe` trait + `check_webview2_or_notice` logic + `#[cfg(windows)]` read-only Registry probe & `MessageBoxW` offline dialog.
- `src-tauri/src/main.rs` & `src-tauri/src/lib.rs` -- Call `windows_guard::ensure_webview2_or_exit()` in `main()` before `markdown_cat_lib::run(t0)`.
- `src-tauri/src/config.rs` -- Strip `\\?\` verbatim prefix in `canonicalize_display_path` (`validate_and_save_storage_dir_at` L303-310); gate `PermissionsExt` tests with `#[cfg(unix)]` (`L768`, `L869-883`, `L1130-1138`) and add Windows path/UNC normalization tests.
- `src-tauri/tauri.conf.json` -- Add `"icons/icon.ico"` to `bundle.icon` (`L31-37`); keep `csp` and `bundle.active` intact.
- `src/components/path-modal.ts` & `src/main.ts` -- Show OS-aware config path hint in `path-modal.ts` (`L44`) and keep `initPayload.default_dir` priority in `main.ts` (`L891`).
- `scripts/verify-portable-build.mjs` & `package.json` -- Run `tauri build --no-bundle` and verify output binary `<= 20 MB`.
- `.github/workflows/portable-build.yml` -- CI matrix (`macos-latest`, `windows-latest`) running tests, `--no-bundle` build, and `<= 20 MB` check.

## Tasks & Acceptance

**Execution:**
- [x] `src-tauri/Cargo.toml` -- Add `windows-sys` under `[target.'cfg(windows)'.dependencies]` with `Win32_Foundation`, `Win32_System_Registry`, `Win32_UI_WindowsAndMessaging` features -- Enable lightweight read-only WebView2 detection and native offline dialog without heavy SDKs.
- [x] `src-tauri/src/windows_guard.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/main.rs` -- Implement testable `WebView2Probe` guard and `MessageBoxW` offline error exit before `tauri::Builder::run` -- Satisfy `E03-REQ-03` and `AD-11`.
- [x] `src-tauri/src/config.rs` -- Normalize Windows `\\?\` UNC prefix after `fs::canonicalize`, gate Unix `PermissionsExt` test helpers behind `#[cfg(unix)]`, and add unit tests for Windows `USERPROFILE` default path and `\\?\` stripping -- Satisfy `E03-REQ-02` and cross-platform `cargo test`.
- [x] `src-tauri/tauri.conf.json`, `src/components/path-modal.ts`, `src/main.ts`, `src/main.test.ts` -- Add `icons/icon.ico` to `bundle.icon`, update modal config path copy for Windows/macOS clarity, and add frontend test coverage for Windows `default_dir` pre-fill -- Satisfy `E03-REQ-01` and `E03-REQ-02`.
- [x] `scripts/verify-portable-build.mjs`, `package.json`, `.github/workflows/portable-build.yml` -- Add `--no-bundle` build + `<= 20 MB` artifact size verification script and cross-platform CI workflow -- Satisfy `E03-REQ-13` and `E03-REQ-14`.

**Acceptance Criteria:**
- E03-REQ-01: WHEN built with `tauri build --no-bundle`, the Host shall produce a single portable executable configured with `icons/icon.ico` and `windows_subsystem = "windows"` without Registry writes or admin elevation.
- E03-REQ-02: WHEN `StorageConfig` is missing or invalid on Windows, the Host shall recommend `%USERPROFILE%\Documents\MarkdownCat` without `\\?\` prefix and pre-fill it in the path modal.
- E03-REQ-03: IF WebView2 Runtime is missing on Windows at startup, THEN the Host shall display a native offline error dialog and exit cleanly without network requests.
- E03-REQ-13 / E03-REQ-14: WHEN the portable verification script or CI workflow runs `tauri build --no-bundle`, it shall verify the single executable size is `<= 20 MB` (`20971520` bytes).

## Implementation Notes

## Plan Change Log

## Review Triage Log

| Finding | Verdict | Route | Evidence |
|---|---|---|---|
| `scripts/verify-portable-build.mjs:747-755` (`npm.cmd` `spawnSync` without `shell: true` / error logging) | high | patch | Node 20.12+ on Windows rejects `.cmd` execution via `spawnSync` without `shell: true` (`EINVAL`), breaking `npm run build:portable` on `windows-latest`. |
| `src-tauri/src/windows_guard.rs:598-604` (`WindowsRegistryWebView2Probe` short-circuits on `"0.0.0.0"` in HKLM before checking HKCU) | medium | patch | `read_reg_sz` returns `Some("0.0.0.0")`, causing `.or_else(...)` to skip HKCU per-user WebView2 when HKLM holds a `"0.0.0.0"` placeholder. |

## Design Notes

- **WebView2 Detection (`windows_guard.rs`)**: Microsoft's documented offline check reads `pv` (REG_SZ) under `SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}` (HKLM) or `Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}` (HKCU). Abstracting `trait WebView2Probe { fn installed_version(&self) -> Option<String>; }` allows unit testing missing/empty/`"0.0.0.0"`/valid versions on any OS while keeping Win32 `RegOpenKeyExW` + `MessageBoxW` isolated under `#[cfg(windows)]`.
- **Windows Canonical Path Normalization (`config.rs`)**: `fs::canonicalize` on Windows returns `\\?\C:\Users\...`. Strip `\\?\UNC\` -> `\\` and `\\?\` -> `` only when followed by a drive prefix (`X:\`), keeping stored `storage_dir` human-readable and matching `%USERPROFILE%\Documents\MarkdownCat`.

## Verification

**Commands:**
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust tests pass (including `windows_guard` and Windows path normalization tests).
- `npm test` -- expected: all Vitest tests pass (`src/main.test.ts`).
- `npm run build` -- expected: TypeScript check (`tsc --noEmit`) and Vite production bundle succeed.
- `node scripts/verify-portable-build.mjs --dry-run` (and `npm run build:portable` when building locally) -- expected: verifies `--no-bundle` artifact size `<= 20 MB` (`20971520` bytes).

**Manual checks (if no CLI):**
- On Windows 10/11 (via CI `windows-latest` or restricted VM), verify `Markdown Cat.exe` launches without admin prompt, pre-fills `%USERPROFILE%\Documents\MarkdownCat`, and shows offline dialog when WebView2 is absent.
