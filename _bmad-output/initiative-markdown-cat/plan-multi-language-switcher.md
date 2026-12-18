---
title: 'Multi-Language (zh-CN / en-US) Switcher'
type: feature
ticket: ''
created: '2026-12-17'
status: built
baseline_revision: 'b40dfad6d1f8c95f5a456857313f84ad6d4d222d'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - src/main.ts
  - src/ipc/client.ts
  - src-tauri/src/config.rs
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** All UI labels, modals, popovers, slash commands, word counts, editor placeholders, and error summaries in Markdown Cat are hardcoded in Simplified Chinese, preventing non-Chinese users from using or switching the interface language.

**Approach:** Add a lightweight, strongly typed TypeScript i18n layer (`zh-CN` and `en-US`) with a statusbar language switcher (plus a compact toggle inside `PathModal` for pre-onboarding), live DOM/CodeMirror/slash-template refresh without restart, `navigator.language` default detection when `locale` is unset, `localStorage` pre-onboarding cache, and `config.json` persistence via `update_locale`.

**Success Signal:** Users can switch between `简体中文` and `English` from the statusbar (or `PathModal` during initial setup) at any time, all visible UI and slash templates update immediately without losing editor state, the choice persists across restarts, and `npm run test`, `npm run build`, and `cargo test` pass.

## Boundaries & Constraints

**Always:**
- Support `zh-CN` and `en-US` with identical typed dictionary keys enforced at compile time (`tsc --noEmit`).
- When `locale` is unset in both `config.json` and `localStorage`, detect default from `navigator.language` (`zh*` -> `zh-CN`, otherwise `en-US`).
- Preserve raw `err.message` technical details alongside translated `ErrorCode` summaries so diagnostics are never lost.
- Keep `main` branch untouched; all work stays on `multi-language`.

**Never:**
- Never add external i18n runtime libraries (`i18next`, etc.) or UI frameworks.
- Never recreate `EditorState` on locale switch (must preserve undo/redo history).
- Never fail or block locale switching during pre-onboarding before `config.json` exists.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| ML-01 | Unconfigured cold start | No `config.locale`, no `localStorage`, `navigator.language = "en-GB"` | Resolves to `en-US`; sets `document.documentElement.lang = "en-US"` | Fallback to `en-US` |
| ML-02 | Pre-onboarding switch | `config.json` absent (`PathModal` open); user picks `en-US` | UI switches immediately; saved to `localStorage`; synced once `config.json` is created | `updateLocale` error does not block UI |
| ML-03 | Live workspace switch | Editor has unsaved text & undo history; user switches `zh-CN` -> `en-US` | Topbar, statusbar, word count, slash commands, placeholder, popovers/modals update; undo history intact; `updateLocale("en-US")` called | Epoch-serialized write; failure shows localized save-pill warning |
| ML-04 | Backend ErrorCode | `AppError { code: "DIR_NOT_WRITABLE", message: "..." }` | Displays localized `DIR_NOT_WRITABLE` summary plus raw detail | Unknown code falls back to raw `err.message` |
| ML-05 | Invalid config locale | `config.json` has `"locale": "fr-FR"` | Normalizes to `navigator.language` or `zh-CN` fallback cleanly | No crash |

</frozen-after-approval>

## Code Map

- `src/i18n/` (new) -- `types.ts`, `zh-CN.ts`, `en-US.ts`, `index.ts` (`t`, `setLocale`, `getLocale`, `onLocaleChange`, `detectDefaultLocale`, `formatLocalizedError`).
- `src-tauri/src/config.rs` (L22, L372-397) -- Mirror `normalize_theme_id` / `update_theme_at` as `normalize_locale_id` / `update_locale_at` writing `"locale"` into `StorageConfig.extra`.
- `src-tauri/src/commands.rs` (L129-134) & `src-tauri/src/lib.rs` (L14, L27) -- Add and register `#[tauri::command] pub fn update_locale`.
- `src/ipc/client.ts` (L22-28, L72-95, L118-180) -- Add `locale?: string` to `StorageConfig` and `updateLocale(locale: string)` to `HostIpcClient` & `ipcClient`.
- `src/components/locale-popover.ts` (new) & `src/styles/workspace.css` (L412-497) -- Statusbar language popover (`anchor: "bottom"`) mirroring `theme-popover.ts`, plus responsive statusbar layout for longer English labels.
- `src/editor/cm-editor.ts` (L1, L116, L199-206) -- Wrap `placeholder(...)` in a `@codemirror/state` `Compartment` and expose `setPlaceholder(text)`.
- `src/workspace/slash-commands.ts` (L21-188) -- Replace static `SLASH_COMMANDS` labels/templates with dynamic `getSlashCommands()` / `t(...)` lookup at filter/render time (inserted templates follow UI locale; `keywords` stay bilingual).
- `src/workspace/word-count.ts` (L59-61) -- Localize `formatWordCount` via `t(...)`.
- `src/components/history-modal.ts`, `export-popover.ts`, `path-modal.ts`, `slash-popover.ts`, `theme-popover.ts`, `toast.ts` -- Replace hardcoded Chinese strings with `t(...)` and expose `refreshLocale()` (or render from `t(...)` on open).
- `src/preview/markdown-preview.ts` (L233-236) -- Localize `[图片不可用: ...]` fallback label.
- `src/main.ts` (L191-284, L360-437, L567-588, L923-927, L1312-1336, L1530-1531) -- Wire `localePopover`, `persistLocale`, `refreshLocaleUi()`, `navigator.language` init, and replace remaining inline Chinese strings.
- `src/main.test.ts` -- Pin `navigator.language` / default locale for existing Chinese assertions and add multi-language switching & persistence tests.

## Tasks & Acceptance

**Execution:**
- [x] `src/i18n/types.ts`, `src/i18n/zh-CN.ts`, `src/i18n/en-US.ts`, `src/i18n/index.ts` -- Create typed i18n dictionary, interpolation `t()`, `navigator.language` detection, `localStorage` cache, subscription bus, and `ErrorCode` formatter -- Provides single source of truth for all UI strings.
- [x] `src-tauri/src/config.rs`, `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs`, `src/ipc/client.ts` -- Add `update_locale_at`, `update_locale` command, and `HostIpcClient.updateLocale` -- Persists `locale` in `config.json` alongside `theme`.
- [x] `src/components/locale-popover.ts`, `src/styles/workspace.css` -- Build statusbar locale selector popover (`anchor: "bottom"`) and responsive statusbar styles -- Mirrors `theme-popover.ts` UX without crowding the topbar.
- [x] `src/editor/cm-editor.ts`, `src/workspace/slash-commands.ts`, `src/workspace/word-count.ts`, `src/preview/markdown-preview.ts` -- Add placeholder `Compartment` and localize workspace/editor/preview modules -- Enables live switching without destroying editor state.
- [x] `src/components/history-modal.ts`, `src/components/export-popover.ts`, `src/components/path-modal.ts`, `src/components/slash-popover.ts`, `src/components/theme-popover.ts`, `src/components/toast.ts` -- Replace hardcoded strings with `t(...)`, add `refreshLocale()` where DOM is persistent, localize relative time in `history-modal.ts`, and add a compact `中 / EN` toggle in `path-modal.ts` header -- Ensures modals and popovers update immediately, including pre-onboarding.
- [x] `src/main.ts`, `index.html` -- Wire statusbar `localePopover`, `initWorkspace()` locale resolution, `localStorage` -> `config.json` sync after onboarding, and `refreshLocaleUi()` -- Connects all statusbar/topbar/dialog/toast flows.
- [x] `src/i18n/index.test.ts`, `src/main.test.ts` -- Add i18n unit tests (key parity, interpolation, `ErrorCode` mapping, `navigator.language`), stabilize existing tests, and add end-to-end locale switch tests -- Verifies all I/O matrix cases.

**Acceptance Criteria:**
- ML-AC-01: WHEN the app starts with no saved `locale`, the system shall resolve `zh-CN` if `navigator.language` starts with `zh` and `en-US` otherwise, and set `<html lang>`.
- ML-AC-02: WHEN the user selects a language in the statusbar popover (or `PathModal` toggle), the system shall update all visible UI text, tooltips, word count, slash command labels/templates, and editor placeholder immediately without clearing document content or undo history.
- ML-AC-03: WHEN `config.json` exists, changing language shall persist `locale` via `update_locale`; when `config.json` does not exist yet, the choice shall persist in `localStorage` and sync on workspace initialization.

## Implementation Notes

## Plan Change Log

## Review Triage Log

### Pass 1 (`quick`) — 0 high, 2 medium, 1 low, 0 false, 0 maybe-false
- **medium | patch** | `src/workspace/save-queue.ts` (L132): `executeSingleWrite` uses `formatErrorMessage(err)` instead of `formatLocalizedError(err)`, omitting localized `ErrorCode` summaries on save failures (ML-04).
- **medium | patch** | `src/main.ts` (L1037): `if (pendingLocale && !normalizeLocaleId(savedConfig.locale))` skips `persistLocale` when `config.json` already has a different locale before `PathModal` confirmation (ML-AC-03).
- **low | patch** | `src/components/slash-popover.ts` (L302-310): `refreshLocale()` re-renders cached `commands` without re-resolving their `label` and `insert` strings from `getSlashCommands()` (ML-AC-02).

## Design Notes

- **Pre-onboarding persistence:** `localStorage.getItem("markdown-cat.locale")` stores the user's explicit choice immediately. During `initWorkspace()`, priority is `config.locale` -> `localStorage` -> `detectDefaultLocale(navigator.language)`. If `localStorage` has an explicit choice and `config.locale` is absent once `config.json` is ready, sync it via `client.updateLocale(...)`.
- **CodeMirror placeholder:** Use `const placeholderCompartment = new Compartment()` in `cm-editor.ts` and `setPlaceholder(text)` via `view.dispatch({ effects: placeholderCompartment.reconfigure(placeholder(text)) })`.
- **Slash commands:** Store translation keys (`labelKey`, `insertKey` or template resolver) on command definitions and compute `label` and `insert` via `t(...)` in `getSlashCommands()` / `filterSlashCommands()`, while keeping `keywords` bilingual so both Chinese and English queries match in either locale.
- **Test compatibility:** Since `jsdom` defaults `navigator.language` to `"en-US"`, set `navigator.language` to `"zh-CN"` in existing Chinese-text test setup in `src/main.test.ts` and add dedicated `en-US` tests.

## Verification

**Commands:**
- `npm run test` -- expected: all Vitest unit and integration tests pass (0 failures).
- `npm run build` -- expected: `tsc --noEmit && vite build` exits 0 with no type errors.
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust tests including `update_locale_at` pass.
