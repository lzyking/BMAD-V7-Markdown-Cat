# Round 2 — Push 1: Red Team

1. **未标记的 `setValue` 事务误触发面板**：`cm-editor.ts` (`L125-129`) 的 `setValue` 未附带 `Transaction.userEvent` 或 `Annotation`，`updateListener` 无法将其与用户输入区分。加固：为 `setValue` 添加 `annotations: Transaction.userEvent.of("setValue")`。
2. **`Escape` 事件冒泡绕过 `slashPopover.isOpen()` 守卫**：CM6 `Prec.highest` keymap 同步关闭 `slashPopover` 后，`keydown` 才冒泡至 `window` 的 `handleGlobalKeyDown`，此时 `isOpen()` 已为 `false`。加固：`handleGlobalKeyDown` 改为检查 `event.defaultPrevented || slashPopover.isOpen()`。
3. **`selectionSet` + 离开清除 `dismissedFrom` 导致纯光标移动误弹**：`updateListener` 监听 `docChanged || selectionSet` 且离开 token 清除 `dismissedFrom`，移入已有 `/to` 即可弹出。加固：仅 `docChanged` 允许打开面板，`selectionSet` 仅关闭或维护状态。
4. **极矮视口（`vh < 340 px`）下 `关闭菜单 esc` 被状态栏遮挡**：缺少对 `.slash-popover` 整体 `maxHeight` 约束及过滤后重定位。加固：限制 `maxHeight = Math.max(120, vh - topbarHeight - statusbarHeight - 8)` 并在列表变化后重算位置。
5. **IME 组合输入期间 `updateListener` 提前触发空匹配关闭**：Task 3 遗漏了 `updateListener` 入口的 `update.view.composing` 守卫。加固：在 `updateListener` 入口显式 `if (update.view.composing) return;`。
