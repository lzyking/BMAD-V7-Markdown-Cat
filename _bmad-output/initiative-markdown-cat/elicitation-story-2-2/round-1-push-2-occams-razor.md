# Round 1 — Push 2: Occam's Razor

### Competing Versions & Simplest Sufficient Version

1. **Version A — CM6-internal `StateField` / `ViewPlugin` architecture:** Overkill for a single-instance UI popover; duplicates `main.ts`'s `themePopover` lifecycle.
2. **Version B — Externalized state in `main.ts` + duplicate `updateListener` + `lastEmptyQuery` controller (current draft):** Nearly minimal, but adds a redundant `updateListener` hook and leaves `Prec.highest` closed-state pass-through, `view.composing`, and `replaceRange` caret offsets underspecified.
3. **Version C — Simplest sufficient version (recommended):** Keep the 2-new-file split (`src/workspace/slash-commands.ts`, `src/components/slash-popover.ts`), extend `cm-editor.ts`'s existing `EditorView.updateListener` (`L105-109`) for `docChanged || selectionSet` + `Prec.highest(keymap.of(...))` gated on `isOpen()` + `view.composing` + `replaceRange(from, to, insert, anchorOffset?, headOffset?)`, and wire open/dismiss state in `main.ts` with `lastEmptyQuery` cleared on non-empty match.

## Findings

1. **Line 40 (`## Boundaries & Constraints`) & Line 70 (`## Tasks & Acceptance`) — IME composing API mismatch in CM6 `keymap`:** Specify checking `view.composing` inside `keymap` handlers and `update.view.composing` inside `EditorView.updateListener`.
2. **Line 70 (`## Tasks & Acceptance` — `src/editor/cm-editor.ts`) — Missing closed-state pass-through on `Prec.highest` keymap:** Explicitly require each `Prec.highest` binding to check `isOpen()` first and return `false` when closed.
3. **Line 68 & Line 70 (`## Tasks & Acceptance`) — `replaceRange` omits caret/selection offset:** Specify `replaceRange(from, to, insert, anchorOffset?, headOffset?)` in a single `view.dispatch({ changes, selection })` transaction.
4. **Line 69 & Line 71 (`## Tasks & Acceptance`) — `jsdom` hazards for `scrollIntoView` and `E02-REQ-05` layout tests:** Guard with `item.scrollIntoView?.({ block: "nearest" })` and test `E02-REQ-05` via a `coordsAtPos` mock/spy or direct positioning helper.
5. **Line 85 (`## Design Notes`) — Incomplete `lastEmptyQuery` reset condition:** Clear `lastEmptyQuery` whenever `filterSlashCommands(query).length > 0` or the trigger becomes `null`/dismissed.
6. **Line 58 (`## Code Map` — `src/editor/cm-editor.ts`) — Redundant `updateListener` and missing `Prec` import note:** Note `Prec` from `@codemirror/state` and reuse existing `EditorView.updateListener` at `L105-109`.
