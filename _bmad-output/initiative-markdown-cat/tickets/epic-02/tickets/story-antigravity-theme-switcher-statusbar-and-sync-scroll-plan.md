---
title: 'Antigravity 多主题切换、状态栏基线与双栏同步滚动'
type: feature
ticket: '1'
created: '2026-12-13'
status: built
baseline_revision: 'ab6d934b0665a7531da05a7205c58314f81cfa64'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran:
  - quick
review_loop_iteration: 0
context:
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/DESIGN.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/EXPERIENCE.md
  - _bmad-output/initiative-markdown-cat/tickets/epic-02/ux-epic-epic-02/mockups/epic-02-prototype.html
  - _bmad-output/initiative-markdown-cat/arch-spine-markdown-cat/arch-spine-markdown-cat.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E02-REQ-06, E02-REQ-07, E02-REQ-08, E02-REQ-09, E02-REQ-10, E02-REQ-11, E02-REQ-12, OKR-4, INV-1, INV-2, INV-3, INV-5

**Problem:** The 24 px statusbar lacks live `{words} 字 · {chars} 字符` counting and dual-pane sync scroll controls, and theme switching is hardcoded to a static `Obsidian Studio` label without `--mc-*` theme presets or `~/.markdown-cat/config.json` persistence.

**Approach:** Add pure CJK+ASCII word/char counting and cross-frame loop-free bidirectional scroll sync (instant, `< 1 px` skip, reset on `New`/history) to the workspace, define `Obsidian Studio` (`obsidian`) / `Midnight Graphite` (`graphite`) / `Paper Studio` (`paper`) via `--mc-*` tokens on `document.documentElement.dataset.theme` (zero hardcoded editor colors), resolve and apply startup theme before first visible paint, wire a shared single-instance `theme-popover` with dual-trigger toggle/re-anchor and focus restore, and serialize/last-write-wins persist `theme` as a top-level `StorageConfig.extra` key in `~/.markdown-cat/config.json` with in-memory fallback and independent `#savePill` failure tracking.

## Boundaries & Constraints

**Always:**
- `INV-1` (纯绿色单文件交付): Bundle all theme styles and UI assets statically; no installer or runtime dependencies.
- `INV-2` (零系统注册表与受保护目录写入): Persist `theme` only inside `~/.markdown-cat/config.json` as a top-level key via `StorageConfig.extra` (preserving `version`, `storage_dir`, `split_ratio`, and unknown `extra` keys); never overwrite malformed config on startup fallback.
- `INV-3` (完全离线运行): Zero outbound network requests or CDN assets.
- `INV-5` (单一纯净工作界面): Keep the single dual-pane workspace without splash or modal interruptions on startup/theme switch; apply startup theme before first visible paint.
- Preserve existing `StorageConfig` fields (`version`, `storage_dir`, `split_ratio`), debounced `.md` `save-queue.ts` state machine, and topbar New / Open History / Storage Path flows.

**Never:**
- Do not implement `/` slash command palette or keyboard insertion (covered by Story 2, `ref: 2.2`).
- Do not let `theme` config persistence failures alter `saveQueue` state, clear `.md` save-failed badges (or vice versa), or trigger the document discard confirmation dialog.
- Do not reload the WebView page or remount the CodeMirror 6 editor when switching themes.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- | --- |
| E02-REQ-06 | Live CJK + ASCII word count | Empty doc (`""`), whitespace/CJK punctuation (`"  ，。"`), mixed (`"你好 snake_case 123!"`), or 10,000-char doc | Empty `0 字 · 0 字符`; punctuation `0 字 · N 字符`; mixed `5 字`; 10,000-char update in `<= 30 ms` (`OKR-4`) | No error expected |
| E02-REQ-07 | Sync scroll toggle | App startup, then click 24 px non-wrapping statusbar `同步滚动: 开` | Starts enabled (`同步滚动: 开`); click toggles to `同步滚动: 关`; session-only, non-shrinking controls | No error expected |
| E02-REQ-08 | Bidirectional scroll & reset | Scroll either pane; overscroll; non-scrollable source/target; `< 1 px` delta; delayed passive `scroll`; `New`/history | Instant proportional sync `[0, max]`; skips non-scrollable or `< 1 px`; cross-frame passive `scroll` blocked; resets on `New`/history | No error expected |
| E02-REQ-09 | Theme palette tokens | Set `dataset.theme` to `obsidian`, `graphite`, `paper` | All `--mc-*` CSS tokens in `DESIGN.md` (surfaces, caret, selection, syntax) apply without hardcoded colors or CM6 remount | Unknown value falls back to `obsidian` |
| E02-REQ-10 | Dual-entry theme switch | Toggle same trigger, switch between topbar `主题` and statusbar picker, `↑`/`↓`/`Enter`/`Esc`/outside-click | Single-instance popover anchors per `DESIGN.md`, highlights active theme, wraps `↑`/`↓`, restores focus on close, updates statusbar name synchronously | No-op write if already active |
| E02-REQ-11 | Config persistence & fallback | Startup with `paper`, legacy config, malformed JSON, non-string, or `"Paper"` in `~/.markdown-cat/config.json` | Valid `theme` applies before first paint and preserves `StorageConfig` + `extra` keys; invalid/corrupt falls back in-memory to `obsidian` without overwriting file | Non-blocking in-memory fallback |
| E02-REQ-12 | Config write failure & ordering | Rapid theme switches with out-of-order/failed write; switch theme while `.md` save-failed is active; retry | Serialized/last-write-wins; active UI keeps theme; `.md` and `theme` failure flags stay independent on `#savePill`; retry clears only `theme` failure | Non-blocking; no theme rollback |

</frozen-after-approval>

## Code Map

- `src/styles/tokens.css` (`L1-30`) -- Currently defines `:root` `--mc-*` tokens for `Obsidian Studio`; add `[data-theme="graphite"]` and `[data-theme="paper"]` token blocks matching `DESIGN.md` (`L53-73`).
- `src/styles/workspace.css` (`L31-41`, `L65-137`, `L154-165`, `L316-333`) -- Topbar, save-pill, `.pane-editor`, `.pane-preview` (`overflow-y: auto`), and 24 px `.statusbar`; add styles for topbar `主题` button, statusbar buttons/separators, and `.theme-popover` (`.from-top` support).
- `src/editor/cm-editor.ts` (`L29-76`, `L78-131`) -- `obsidianEditorTheme` uses `--mc-*` CSS vars; `view.scrollDOM` is the `.cm-scroller` scrollable element.
- `src/preview/markdown-preview.ts` (`L89-143`) -- `container` (`#previewPane`) is the scrollable element; `renderNow` preserves `scrollTop`.
- `src/main.ts` (`L41-77`, `L158-251`, `L285-307`) -- `renderShell`, `updateSavePill`, `unlockWorkspace`, `resetToBlankNew`, `historyModal.onSelect`; wire word count, sync scroll, and theme switcher. Do NOT alter `saveQueue`, New/History/Path flows, or close guard.
- `src/ipc/client.ts` (`L19-24`, `L56-66`, `L89-117`) -- `StorageConfig` and `HostIpcClient`; add `theme?: string` (optional) on `StorageConfig` and `updateTheme(theme: string): Promise<string>`.
- `src-tauri/src/config.rs` (`L9`, `L23-30`, `L151-227`, `L332-345`) -- `CONFIG_MUTEX`, `StorageConfig` (with `#[serde(flatten)] pub extra`), `read_config_file`, `write_config_atomic`, and `update_split_ratio_at` pattern to mirror for `update_theme_at`.
- `src-tauri/src/commands.rs` (`L94-98`) & `src-tauri/src/lib.rs` (`L18-28`) -- Register `update_theme` Tauri command.
- `src/main.test.ts` (`L22-55`) -- Extend `makeClient()` mock and add unit/DOM/performance tests.

## Tasks & Acceptance

**Execution:**
- [x] `src/styles/tokens.css`, `src/styles/workspace.css`, `src/editor/cm-editor.ts` -- Define `[data-theme="obsidian"|"graphite"|"paper"]` `--mc-*` variables, bind all CM6 surfaces/caret/selection/syntax to `--mc-*` (zero hardcoded colors), and add topbar `主题` button, 24 px non-wrapping/non-shrinking statusbar controls, and `.theme-popover` styles -- Implements E02-REQ-07, E02-REQ-09 and UX `DESIGN.md` / `EXPERIENCE.md` layout.
- [x] `src/workspace/word-count.ts` -- Create pure CJK (ideographs/kana/hangul excluding punctuation) + `[A-Za-z0-9]+` word and `text.length` char counter (`countWordsAndChars`) -- Keeps counting O(n) and isolated for `<= 30 ms` `OKR-4` unit & perf testing (E02-REQ-06).
- [x] `src/workspace/sync-scroll.ts` -- Create `createSyncScrollController` with `isEnabled` (default `true`, session-only), instant sync (no smooth-scroll), `< 1 px` delta skip, cross-frame feedback-loop guard, `scrollHeight <= clientHeight` skip on both panes, and `reset()` for `New`/history load -- Implements E02-REQ-07, E02-REQ-08 cleanly without feedback loops.
- [x] `src/workspace/theme-manager.ts`, `src/components/theme-popover.ts` -- Define `ThemeId` (`obsidian` | `graphite` | `paper`), exact lowercase normalization/fallback (`obsidian`), `document.documentElement.dataset.theme` application, and single-instance dual-anchor `theme-popover` with same-trigger toggle, cross-trigger re-anchor, `outside-click` excluding triggers, active-theme initial highlight, wraparound `↑`/`↓`/`Enter`/`Esc`, and focus restore -- Implements E02-REQ-09, E02-REQ-10, E02-REQ-11.
- [x] `src-tauri/src/config.rs`, `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs`, `src/ipc/client.ts` -- Add `update_theme_at` (persisting top-level `theme` via `StorageConfig.extra` with `CONFIG_MUTEX` + `write_config_atomic`, preserving `StorageConfig` and other unknown `extra` keys, in-memory fallback without overwriting corrupt config), `update_theme` command, and `ipcClient.updateTheme` -- Implements E02-REQ-11 persistence.
- [x] `src/main.ts` -- Resolve and apply startup `dataset.theme` before first visible workspace paint; wire statusbar word count, sync scroll button + `New`/history scroll reset, topbar/statusbar theme triggers, serialized/last-write-wins `updateTheme` calls, and independent `themeSaveFailed` vs `.md` `docSaveStatus` tracking on `#savePill` -- Integrates E02-REQ-06..E02-REQ-12 without touching `saveQueue` or existing flows.
- [x] `src/main.test.ts`, `src-tauri/src/config.rs` -- Add frontend unit/DOM/10k-char perf/negative tests (empty, whitespace/CJK punctuation, `snake_case`, `< 1 px`/cross-frame sync scroll, popover toggle/re-anchor/focus restore, out-of-order/failed theme writes with active `.md` save-failed badge) and Rust `update_theme_at` / corrupt-JSON fallback tests -- Verifies all I/O matrix cases and `OKR-4`.

**Acceptance Criteria:**
- E02-REQ-06: WHEN document content changes, Statusbar shall update `{words} 字 · {chars} 字符` within `<= 30 ms` (`OKR-4`), counting CJK ideographs/kana/hangul (excluding punctuation) + `[A-Za-z0-9]+` tokens and `text.length` chars.
- E02-REQ-07: WHEN Workspace UI launches, dual-pane sync scroll shall default to enabled (`同步滚动: 开`), and clicking the session-only 24 px statusbar toggle (non-wrapping, non-shrinking) shall switch between `同步滚动: 开` and `同步滚动: 关`.
- E02-REQ-08: WHEN either pane scrolls while sync is enabled and both panes are scrollable, Workspace UI shall immediately sync the opposite pane proportionally within `[0, 1]`, skip `< 1 px` deltas, block cross-frame passive scroll loops, and reset scroll positions on `New` or history load.
- E02-REQ-09: WHEN `document.documentElement.dataset.theme` is set to `obsidian`, `graphite`, or `paper`, all `--mc-*` tokens in `DESIGN.md` (including editor surfaces, caret, selection, and syntax) shall apply with zero hardcoded colors and without remounting the editor.
- E02-REQ-10: WHEN the writer activates topbar `主题` or statusbar picker (displaying the active theme name), Workspace UI shall toggle/re-anchor a single-instance `theme-popover` (initial highlight on active theme, wraparound `↑`/`↓`, `Enter`/`Esc`/outside-click close excluding triggers, focus restore), apply the theme synchronously without reload, and close without redundant writes if already active.
- E02-REQ-11: WHEN Host Core loads or saves `~/.markdown-cat/config.json`, exact lowercase `theme` shall persist as a top-level key via `StorageConfig.extra` (preserving `StorageConfig` and other unknown `extra` keys), resolve before first visible paint, and fall back in-memory to `obsidian` without overwriting if missing, malformed, or unknown.
- E02-REQ-12: WHEN saving `theme` to `~/.markdown-cat/config.json` fails, Host Core/UI shall apply serialized/last-write-wins ordering, keep the active session theme, track `theme` save failure independently from `.md` document save failure so neither clears the other's `#savePill` badge, and clear the `theme` failure state on a subsequent latest successful `theme` save.

## Implementation Notes

## Plan Change Log

- **2026-12-13**: Synced plan with Round 1 & Round 2 `bmad-advanced-elicitation` updates to `story-antigravity-theme-switcher-statusbar-and-sync-scroll.md` (`theme` vs `.md` `#savePill` failure isolation, serialized/last-write-wins theme writes, `< 1 px` sync-scroll skip + cross-frame guard + doc switch reset, pre-first-paint theme resolution, `theme-popover` dual-trigger toggle/re-anchor & focus restore, exact CJK/ASCII word-count rules).

## Review Triage Log

| Finding | Verdict | Route | Evidence |
| --- | --- | --- | --- |
| `src/main.ts` L154, L300, L628–629 (`E02-REQ-11`: startup theme applied after `renderShell(root)` and async `client.initWorkspace()`) | `medium` | `patch` | Verified in `src/main.ts` L154/L628–629: `renderShell(root)` mounts DOM and `applyThemeUi("obsidian")` runs before `await client.initWorkspace()`, allowing first paint in `obsidian` before switching to persisted `paper`/`graphite`. |

## Design Notes

- **Theme ID normalization**: Canonical IDs are exact lowercase `"obsidian"` (`Obsidian Studio`), `"graphite"` (`Midnight Graphite`), and `"paper"` (`Paper Studio`) matching `epic-02-prototype.html` and CSS `[data-theme="..."]` selectors. `normalizeThemeId()` accepts only exact `"obsidian" | "graphite" | "paper"` (rejecting `"Paper"`, `" paper "`, non-strings, etc.) and falls back in-memory to `"obsidian"` without overwriting malformed `config.json`.
- **Independent `#savePill` failure tracking & write ordering**: `main.ts` tracks `docSaveStatus` (driven by `saveQueue`) and `themeSaveFailed` (driven by serialized/versioned `updateTheme` requests) separately. `renderSavePill()` shows `.md` failure when `docSaveStatus === "failed"`, shows `"保存失败：主题配置未落盘"` when `themeSaveFailed` is true, and clears `themeSaveFailed` only when the latest `theme` write succeeds—never clearing `docSaveStatus === "failed"` or mutating `saveQueue`.
- **Cross-frame sync scroll guard & reset**: `createSyncScrollController` computes `ratio = clamp(source.scrollTop / (source.scrollHeight - source.clientHeight), 0, 1)`, skips `< 1 px` target deltas, assigns `target.scrollTop` instantaneously (no smooth-scroll), and suppresses passive/cross-frame `scroll` callbacks matching the programmatic write (or across two animation frames) while exposing `reset()` for `New` / history load.

## Verification

**Commands:**
- `npm test` -- expected: all Vitest unit, DOM, performance (`<= 30 ms` on 10,000-char doc), and negative tests pass.
- `npm run build` -- expected: `tsc --noEmit` and `vite build` succeed with zero errors.
- `cargo test --manifest-path src-tauri/Cargo.toml` -- expected: all Rust config and `update_theme_at` tests pass.

**Manual checks (if no CLI):**
- Launch app, switch themes via topbar `主题` and statusbar picker, restart to confirm persistence in `~/.markdown-cat/config.json`, type mixed CJK/English text to verify live word count, and scroll a long document to verify bidirectional sync and toggle.
