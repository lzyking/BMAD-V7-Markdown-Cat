---
title: '/ 快捷语法命令面板与键盘插入'
type: feature
ticket: '2'
created: '2026-12-13'
status: built
baseline_revision: 'f260fd53a3cffb1a32d4df6faa20e11c85048722'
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

**Traces:** E02-REQ-01, E02-REQ-02, E02-REQ-03, E02-REQ-04, E02-REQ-05, OKR-4, INV-3, INV-5

**Problem:** Writers have no `/` quick-syntax command palette in the CodeMirror 6 source editor to discover, filter, and insert common Markdown syntax via keyboard.

**Approach:** Add a pure 13-item `SLASH_COMMANDS` registry and line-start/post-whitespace `/` matcher (suppressing URLs/paths and tracking empty-match dismissal), a single-instance `slash-popover` component with keyboard navigation, empty-match hint, and viewport-aware flip/clamp above the 24 px statusbar, and high-priority CM6 keymap/transaction integration in `cm-editor.ts` + `main.ts` so insertions preserve CM6 undo history and update the live preview within `<= 30 ms`.

## Boundaries & Constraints

**Always:**
- `INV-3` (完全离线运行): Zero outbound network requests or external assets.
- `INV-5` (单一纯净工作界面): Keep the `/` popover non-modal, anchored to the caret, and closed on document switch, modal open, `Esc`, or `Backspace` over `/`.
- Preserve CodeMirror 6 `history()` undo/redo stack, existing `Tab` indentation (`indentWithTab`), `resetValue` state replacement, and `markdown-it` `html: false` / `isSafeUri` sanitization.

**Never:**
- Do not intercept keys during IME composition (`view.composing` in CM6 `keymap`/`updateListener`, `event.isComposing` / `keyCode === 229` on DOM `keydown` listeners).
- Do not open the `/` popover inside URLs (`https://example.com`) or file paths (`src/main`), on non-collapsed selections, or on `undo`/`redo`/programmatic `setValue` transactions; do not overwrite raw typed text when dismissing on `Esc`, `Backspace`, or continued non-matching input.
- Do not introduce `epic-03` export/asset behaviors or remount `EditorView`.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E02-REQ-01 | Slash trigger at line start or whitespace | Type `/` at line start or after space/tab | 13-item `.slash-popover.open` opens below caret with item 1 (`标题 1`) `.active` | Fallback to editor rect if `coordsAtPos` is null |
| E02-REQ-02 | URL and file path suppression | Type `https://example.com` or `src/main` | `/` preceded by non-whitespace (`:`, `c`) keeps popover closed | No error expected |
| E02-REQ-03 | Filter, keyboard nav, and insert | Type `/to`, press `ArrowDown`/`ArrowUp`/`Enter` | Filters to `待办事项`, wraps `ArrowUp`/`ArrowDown`, replaces `/to` with `- [ ] `, places caret, updates preview in `<= 30 ms` (`OKR-4`), undoable via CM6 `undo` | No error expected |
| E02-REQ-04 | Empty match, extra char, `Esc`, `Backspace` | Type `/to` -> `/tox` -> `/toxz`; or `Esc`; or `Backspace` over `/` | First mismatch (`/tox`) shows `无匹配语法，继续输入将关闭`; extra non-matching char (`/toxz`), `Esc`, or `Backspace` over `/` closes popover preserving raw text | `Esc` locks `dismissedFrom`; empty-auto-close recovers on backspace to valid prefix |
| E02-REQ-05 | Viewport flip & horizontal clamp | Trigger `/` near bottom (above 24 px statusbar) or right edge | Flips above caret (`top = caretTop - height - 4`) when below overflows and above fits; caps `maxHeight` to `Math.max(120, vh - topbarHeight - statusbarHeight - 8)` and clamps `top`/`left` keeping `关闭菜单 esc` visible | Safe clamp if viewport is small (`vh < 66 + height` or `vw < 284 px`) |

</frozen-after-approval>

## Code Map

- `src/editor/cm-editor.ts` (`L15-28`, `L88-141`) -- CM6 `EditorView` setup with `history()`, `indentWithTab`, `defaultKeymap`, `EditorView.updateListener` (`L105-109`), `setValue` (`L125-129`), `resetValue` (must preserve `resetValue` and `EditorView` identity). Tag `setValue` with `Transaction.userEvent.of("setValue")`, add `Prec.highest(keymap.of(...))` (`Prec`/`Transaction` from `@codemirror/state`), extend existing `EditorView.updateListener`, and add `replaceRange(from, to, insert, selection?)`.
- `src/preview/markdown-preview.ts` (`L73-129`) -- `markdown-it` (`html: false`, `isSafeUri`, task list checkbox plugin) and `scheduleRender`/`renderNow` (`<= 30 ms` `OKR-4` budget). Reuse as-is.
- `src/styles/tokens.css` (`L1-84`) -- `--mc-*` theme tokens and `--mc-topbar-height` (34px), `--mc-statusbar-height` (24px). Reuse as-is.
- `src/styles/workspace.css` (`L31-41`, `L324-337`, `L412-434`, `L500-513`) -- Topbar, statusbar, `.theme-popover` (`z-index: 50`), `.scrim` (`z-index: 30`). Add `.slash-popover` (`z-index: 40`, `width: 268px`, `.slash-list` `max-height: 280px`) tokens.
- `src/main.ts` (`L292-386`, `L420-467`, `L544-560`, `L671-685`) -- `appShell`, `themePopover`, `unlockWorkspace`, `resetToBlankNew`, `historyModal`, `handleGlobalKeyDown`, `destroy()`. Wire `slashPopover` and close it on doc reset/switch/modals/destroy.
- `src/main.test.ts` (`L20-64`, `L274-292`, `L606`, `L730`, `L1181`) -- Vitest `jsdom` suite with `makeRoot()`, `makeClient()`, `bootstrapWorkspace()`, `undo()` checks, and `<= 30 ms` perf tests.

## Tasks & Acceptance

**Execution:**
- [x] `src/workspace/slash-commands.ts` -- Define the 13 `SLASH_COMMANDS` per `EXPERIENCE.md` & `epic-02-prototype.html` (keywords, icon, hint, insert text, and relative `{ anchorOffset, headOffset? }` selection), pure `matchSlashTrigger(lineText, cursorInLine)` (line-start/whitespace `/` + URL/path guard returning `{ query, matchStartInLine }`), and case-insensitive (`.toLowerCase()`) `filterSlashCommands(query)` -- Isolates pure matching/filtering logic for unit testing (E02-REQ-01..E02-REQ-04).
- [x] `src/components/slash-popover.ts`, `src/styles/workspace.css` -- Build `createSlashPopover` (`.slash-popover` DOM with `插入语法` header, `#slashList`, `无匹配语法，继续输入将关闭` empty state, `关闭菜单 esc` footer, `ArrowUp`/`ArrowDown` wrap + `item.scrollIntoView?.({ block: "nearest" })`, `Enter` & `.slash-item` click confirm, `mousedown` preventDefault, outside-click close, dynamic `maxHeight` cap + re-position after filter height changes, and viewport flip/clamp with injectable geometry reader for `jsdom`) and add `--mc-*` CSS rules -- Implements E02-REQ-01, E02-REQ-03, E02-REQ-04, E02-REQ-05.
- [x] `src/editor/cm-editor.ts`, `src/main.ts` -- Tag `setValue` with `Transaction.userEvent.of("setValue")`, add `Prec.highest` CM6 slash keymap (`ArrowUp`, `ArrowDown`, `Enter`, `Escape`; returns `false` when closed or during `view.composing`; on empty match, `ArrowUp`/`ArrowDown` no-op and `Enter` closes popover then returns `false`), extend existing `EditorView.updateListener` (`if (update.view.composing) return;`, reading only `doc.lineAt(head).text`, opening only on `docChanged` with `selection.main.empty` and not `undo`/`redo`/`setValue`, while `selectionSet` only updates/closes open popover), and add single-transaction `replaceRange(from, to, insert, selection?)` preserving `history()` undo/redo; wire `slashPopover` in `main.ts`, guard `handleGlobalKeyDown` with `event.defaultPrevented || slashPopover.isOpen()`, re-position/close on `.cm-scroller` `scroll` and `window` `resize`, and close on `resetToBlankNew`, `historyModal` open/select, `pathModal` open, `themePopover` open, and `destroy()` -- Integrates E02-REQ-01..E02-REQ-05 and `OKR-4` without breaking `Tab`, `undo`, or `EditorView` identity.
- [x] `src/main.test.ts` -- Add unit, DOM, negative, and `<= 30 ms` `OKR-4` tests (measuring synchronous `renderNow` on a 10,000-char doc after `replaceRange`) covering all 13 items, line-start/space trigger, `https://example.com` and `src/main` suppression, `/to` -> `Enter` or item click -> `- [ ] ` + task checkbox + `undo` (without re-opening), `/TO` case-insensitive filter, paired-syntax caret placement, `/to` -> `/tox` empty hint -> `/toxz` close (and backspace recovery to `/to`), `Esc`/`Backspace` close preserving raw text (and no re-open on `/tod` after `Esc` or earlier-doc edits), `setValue` non-trigger, bottom/right/small-viewport flip/clamp via mocked geometry, and `Tab`/IME safety -- Verifies every I/O matrix row and invariant.

**Acceptance Criteria:**
- E02-REQ-01..E02-REQ-05 & OKR-4: WHEN `/` triggers the palette in a 10,000-char document and `/to` + `Enter` inserts `- [ ] `, the preview pane shall render the task checkbox within `<= 30 ms` while preserving CM6 undo/redo and `Tab` indentation.

## Implementation Notes

## Plan Change Log

## Review Triage Log

- Pass 1 (`quick`): 0 findings (0 high / 0 medium / 0 low / 0 false / 0 maybe-false). `E02-REQ-01`..`E02-REQ-05`, `OKR-4`, `INV-3`, `INV-5`, and all edge cases verified against the diff and context specs.

## Design Notes

- **URL/path guard**: `matchSlashTrigger` inspects only the text on the current line up to `head` matching `/(?:^|\s)\/([^\s]*)$/`. Because `https://example.com` and `src/main` have non-whitespace immediately before `/`, they never match; no special-case URL parser is needed.
- **Empty-match & `Esc` dismiss state machine**: `main.ts` tracks `lastEmptyQuery` and `dismissedFrom` (mapped across `docChanged` via `tr.changes.mapPos(dismissedFrom)` and cleared only on `resetValue`, deleting past `dismissedFrom`, or triggering a different `/` token—never on cursor movement alone). When `filterSlashCommands(query)` has `> 0` matches, `lastEmptyQuery` is cleared; on first mismatch (`0` matches), the popover stays open showing `无匹配语法，继续输入将关闭`. Extending `query` while already empty closes the popover (and allows reopening if the user backspaces back to a valid prefix with `> 0` matches), whereas pressing `Esc` sets `dismissedFrom` to the `/` index so typing more on that token does not reopen the popover.
- **Popover z-index & focus**: `.slash-popover` uses `z-index: 40` (above `.scrim` 30, below `.theme-popover` 50) and `mousedown` `preventDefault()` on items/footer so CM6 never loses editor focus on click.

## Verification

**Commands:**
- `npm test` -- expected: all Vitest unit, DOM, negative, and `<= 30 ms` `OKR-4` tests pass.
- `npm run build` -- expected: `tsc --noEmit` and `vite build` succeed with zero errors.

**Manual checks (if no CLI):**
- Launch app, type `/to` + `Enter` to verify `- [ ] ` insertion and task checkbox preview, test `https://` suppression, and trigger `/` near the bottom/right edge above the 24 px statusbar to verify flip and clamp.
