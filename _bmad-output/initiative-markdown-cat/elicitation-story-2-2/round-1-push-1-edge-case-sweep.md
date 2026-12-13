# Round 1 — Push 1: Edge Case Sweep

| Boundary Input / Condition | What the Draft Does | Status |
|---|---|---|
| Empty doc `""`, caret at `0` | `matchSlashTrigger` finds no `/`; popover stays closed | Pass |
| `/` at line start or after space / `\t` | `/(?:^|\s)\/([^\s]*)$/` matches; opens 13-item popover with item 1 active | Pass |
| `https://example.com` or `src/main` | Preceded by non-whitespace (`:`, `c`); regex does not match; stays closed | Pass |
| `//` (double slash at line start) | Matches first `/` with `query = "/"`, showing empty-match hint instead of suppressing | Flag |
| Non-empty selection ending after `/to` | `matchSlashTrigger` only checks `head`, not `selection.main.empty`; would open on drag-selection | **Fail** |
| `Cmd+Z` (`undo`) after `/to` -> `- [ ] ` | Restores `/to`; unguarded `docChanged` hook would immediately re-open popover on `/to` | **Fail** |
| `/zzz` (0 matches) + `Enter` / `ArrowUp` / `ArrowDown` | Empty-match state keeps popover open, but keymap behavior for `Enter` / arrows on empty list is unspecified | **Fail** |
| `/zzz` dismissed, then edit earlier in doc | `dismissedFrom` stored as raw index shifts on earlier insert/delete, causing dismissed `/token` to re-open | **Fail** |
| `/TO` or `/H1` (uppercase filter query) | Case-folding in `filterSlashCommands(query)` is unspecified | **Fail** |
| Insert multi-line / wrapped syntax (e.g. code block, link) | `replaceRange` helper in `cm-editor.ts` has no specified caret/selection offset parameter | **Fail** |
| Small viewport (`vh < ~340 px` or `vw < 284 px`) | `top = caretTop - height - 4` has no vertical clamp; `[8, vw - width - 8]` inverts when `vw < 284` | **Fail** |
| `coordsAtPos` returns `null` (e.g. `jsdom` / scrolled off-screen) | Falls back to editor rect without throwing | Pass |
| IME composition (`view.composing` / `keyCode === 229`) | Plan references `event.isComposing` / `keyCode === 229`, but CM6 `keymap` commands only receive `EditorView` (`view.composing`) | Flag |
| 10,000-char doc, `/` + `/to` + `Enter` | Line-local regex + single-transaction dispatch; `OKR-4` (`<= 30 ms`) tested | Pass |

## Findings

1. **`## Tasks & Acceptance` (lines 69–70) & `## Design Notes` (line 85) — Unspecified `Enter` / arrow behavior on empty-match state:** When `filteredItems.length === 0`, `ArrowUp`/`ArrowDown` should be no-ops and `Enter` should close the popover and return `false` so CM6 inserts a normal newline preserving raw text.
2. **`## Tasks & Acceptance` (line 70) & `## Design Notes` (line 84) — Non-collapsed selection and `undo`/programmatic `docChanged` re-trigger:** Require `state.selection.main.empty` before matching, and ignore `undo`/`redo` and programmatic `setValue` transactions when deciding to open the popover.
3. **`## Design Notes` (line 85) — Unmapped `dismissedFrom` offset drifts on earlier edits:** Map `dismissedFrom` across `docChanged` via `tr.changes.mapPos(dismissedFrom)` (and clear on `resetValue` or leaving the token).
4. **`## I/O & Edge-Case Matrix` (`E02-REQ-05`, line 52) & `## Tasks & Acceptance` (line 69) — Missing vertical clamp and inverted horizontal clamp on small viewports:** Clamp `top` to `[topbarHeight + 4, Math.max(topbarHeight + 4, vh - statusbarHeight - height - 4)]` and `left` with `Math.max(8, Math.min(left, vw - width - 8))`.
5. **`## Code Map` (line 58) & `## Tasks & Acceptance` (lines 68, 70) — `replaceRange` lacks caret/selection offset for inserted templates:** Specify `replaceRange(from, to, insert, selection?: { anchorOffset: number; headOffset?: number })` in one `view.dispatch` transaction.
6. **`## Boundaries & Constraints` (line 40) & `## Tasks & Acceptance` (lines 68, 70) — Case-sensitive filtering & CM6 IME guard mismatch:** Specify `.toLowerCase()` normalization in `filterSlashCommands(query)` and `view.composing` in CM6 `keymap` / `updateListener`.
