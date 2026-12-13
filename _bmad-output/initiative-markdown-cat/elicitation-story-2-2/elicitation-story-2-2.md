# Advanced Elicitation Report — Story 2 (`/ 快捷语法命令面板与键盘插入`)

- **Target:** `_bmad-output/initiative-markdown-cat/tickets/epic-02/tickets/story-slash-syntax-command-palette-and-keyboard-insertion-plan.md`

## Round 1

- **Pushes:**
  - `round-1-push-1-edge-case-sweep.md` (`Edge Case Sweep`)
  - `round-1-push-2-occams-razor.md` (`Occam's Razor`)
  - `round-1-push-3-pre-mortem-analysis.md` (`Pre-mortem Analysis`)

### Proposed Revision

1. **IME 守卫与 `Prec.highest` 按键放行 / 空匹配与 `Escape` 行为**（`## Boundaries & Constraints`、`## Tasks & Acceptance` Task 3）：
   - CM6 `keymap` 与 `updateListener` 回调仅接收 `EditorView`，改用 `view.composing`（并在 DOM `keydown` 监听中保留 `event.isComposing || event.keyCode === 229` 守卫）。
   - `Prec.highest(keymap.of(...))` 在面板关闭时必须优先检查 `isOpen()` 并返回 `false`；空匹配态下 `ArrowUp`/`ArrowDown` 不移动光标且不报错，`Enter` 关闭面板并返回 `false`（允许正常换行并保留原始文本）。
   - `main.ts` 的 `handleGlobalKeyDown` 增加 `slashPopover.isOpen()` 守卫，避免 CM6 `Escape` 冒泡触发双重关闭。
2. **`replaceRange` 光标/选区偏移与大小写无关过滤**（`## Code Map`、`## Tasks & Acceptance` Task 1 & Task 3）：
   - 明确 `replaceRange(from, to, insert, selection?: { anchorOffset: number; headOffset?: number })` 在单次 `view.dispatch` 事务中同时替换文本并设置 `EditorSelection.range`（默认落于 `insert` 末尾），保持单步 `undo`。
   - 明确 `filterSlashCommands(query)` 使用 `.toLowerCase()` 做大小写无关匹配。
3. **触发守卫与 `dismissedFrom` / `lastEmptyQuery` 状态机**（`## Tasks & Acceptance` Task 3、`## Design Notes`）：
   - 触发前要求 `state.selection.main.empty`，且忽略 `undo`/`redo` 与编程式 `setValue` 事务，避免撤销或框选时误弹。
   - `Esc` 关闭与空匹配继续输入关闭均将 `dismissedFrom` 设为 `/` 索引，并在 `docChanged` 时通过 `tr.changes.mapPos(dismissedFrom)` 随前文编辑同步映射（`resetValue` 或光标离开该 token 时清除）；当 `filterSlashCommands(query).length > 0` 或触发失效时清空 `lastEmptyQuery`。
4. **复用现有 `EditorView.updateListener` 与 `OKR-4` 行级性能口径**（`## Code Map`、`## Tasks & Acceptance` Task 3 & Task 4）：
   - 复用 `cm-editor.ts` `L105-109` 现有 `EditorView.updateListener` 处理 `update.docChanged || update.selectionSet`，并注明 `Prec` 来自 `@codemirror/state`。
   - `/` 触发匹配仅读取 `view.state.doc.lineAt(head).text`（不在选区变化时调用 `doc.toString()`），Task 4 明确 `OKR-4`（`<= 30 ms`）测量 10,000 字符文档上 `replaceRange` 触发同步 `renderNow` 的耗时。
5. **小视口上下/左右安全夹紧与 `jsdom` 可测性**（`## I/O & Edge-Case Matrix` `E02-REQ-05`、`## Tasks & Acceptance` Task 2 & Task 4）：
   - 翻转后对 `top` 做 `[topbarHeight + 4, Math.max(topbarHeight + 4, vh - statusbarHeight - height - 4)]` 夹紧，对 `left` 做 `Math.max(8, Math.min(left, vw - width - 8))` 夹紧，防止超小视口下被顶栏遮挡或负坐标。
   - `slash-popover.ts` 使用 `item.scrollIntoView?.({ block: "nearest" })` 兼容 `jsdom`，并提供可注入的几何读取/测试边界以便在 `jsdom` 中确定性验证 `E02-REQ-05`。

### Set Aside

- 无（所有发现均直接命中计划与实现缺口，已全部纳入修订）。

### Status

- **Round 1 applied** (2026-12-13): Changes 1, 2, 3, 4, 5 all **applied** to `story-slash-syntax-command-palette-and-keyboard-insertion-plan.md`.

## Round 2

- **Pushes:**
  - `round-2-push-1-red-team.md` (`Red Team`)
  - `round-2-push-2-consistency-check.md` (`Consistency Check`)
  - `round-2-push-3-user-focus-group.md` (`User Focus Group`)

### Proposed Revision

1. **`setValue` 事务标记与 `updateListener` IME 守卫**（`## Code Map`、`## Tasks & Acceptance` Task 3 — 由 *Red Team #1, #5 / Consistency Check #2 / User Focus Group #2* 驱动）：
   - `cm-editor.ts` 的 `setValue` 在 `view.dispatch` 中附带 `annotations: Transaction.userEvent.of("setValue")`（`Transaction` 来自 `@codemirror/state`），同时 `updateListener` 入口显式检查 `if (update.view.composing) return;`。
2. **`docChanged` 打开 vs `selectionSet` 仅关闭、点击/滚动/缩放行为与 `handleGlobalKeyDown` 守卫**（`## Tasks & Acceptance` Task 2 & Task 3 — 由 *Red Team #2, #3 / User Focus Group #1, #5* 驱动）：
   - 仅 `docChanged`（用户输入）允许打开面板；`selectionSet` 仅用于更新/关闭已打开面板（防止纯光标移动误弹）。
   - `createSlashPopover` 支持点击 `.slash-item` 触发与 `Enter` 相同的插入回调（保留 `mousedown` `preventDefault()`），并在 `.cm-scroller` `scroll` 与 `window` `resize` 时重定位或关闭面板。
   - `handleGlobalKeyDown` 改为检查 `event.defaultPrevented || slashPopover.isOpen()`，避免 CM6 `Prec.highest` 同步关闭面板后冒泡触发二次关闭。
3. **区分 `Esc` 抑制与空匹配退格恢复、映射 `dismissedFrom` 及修正失配示例**（`## I/O & Edge-Case Matrix` `E02-REQ-04`、`## Tasks & Acceptance` Task 4、`## Design Notes` — 由 *Consistency Check #1, #4 / User Focus Group #3* 驱动）：
   - `Esc` 主动关闭写入 `dismissedFrom` 并随 `tr.changes.mapPos(dismissedFrom)` 映射，仅在 `resetValue`、删除越过 `dismissedFrom` 或触发其他 `/` token 时清除（不在光标离开时清除，确保前文编辑后不重弹）。
   - 空匹配继续输入自动关闭后，退格回到 `filterSlashCommands(query).length > 0` 的有效前缀时允许重新打开；`E02-REQ-04` 与 Task 4 示例修正为 `/to` -> `/tox`（首个失配显示提示）-> `/toxz`（关闭），或 `/z` -> `/zz`。
4. **超矮视口 `maxHeight` 约束、列表变化后重定位与 `vh` 阈值修正**（`## I/O & Edge-Case Matrix` `E02-REQ-05`、`## Tasks & Acceptance` Task 2 — 由 *Red Team #4 / Consistency Check #3* 驱动）：
   - 将面板 `maxHeight` 动态约束为 `Math.max(120, vh - topbarHeight - statusbarHeight - 8)`（`.slash-list` 自适应滚动），每次过滤重渲染后按最新高度重算位置，并将 `E02-REQ-05` 阈值修正为 `vh < 66 + height`（完整 13 项约 `410 px`）。
5. **纯行文本 `matchSlashTrigger(lineText, cursorInLine)` 与 13 项命令规范引用**（`## Tasks & Acceptance` Task 1、`## Design Notes` — 由 *Consistency Check #5 / User Focus Group #4* 驱动）：
   - `matchSlashTrigger(lineText, cursorInLine)` 接收纯行文本与行内偏移（返回 `{ query, matchStartInLine }`），保持 `slash-commands.ts` 与 CM6 解耦；明确 13 项命令的关键词、图标、提示与落点以 `EXPERIENCE.md` 与 `epic-02-prototype.html` 为准。

### Set Aside

- 无。

### Status

- **Round 2 applied** (2026-12-13): Changes 1, 2, 3, 4, 5 all **applied** to `story-slash-syntax-command-palette-and-keyboard-insertion-plan.md`.
