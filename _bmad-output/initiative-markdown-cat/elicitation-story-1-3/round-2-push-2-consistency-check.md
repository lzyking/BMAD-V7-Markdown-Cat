### 一致性检查：相互冲突的声明对

1. **快捷键守卫条件 vs. 历史模态框并发互斥**：`Code Map` 遗漏了 `!historyModal.isOpen()`，与历史弹窗独占键盘导航的约定冲突。保留后者并补齐 `!historyModal.isOpen()`。
2. **路径切换 `onConfirmed` 双模式分支 vs. `Code Map` / `Tasks` 遗漏**：`Design Notes` 要求区分正常切换与恢复模式，但 `Code Map` / `Tasks` 未列出改造 `createPathModal` 的 `onConfirmed` 回调（且正常切换需传入 `{ cancellable: true }`）。
3. **编程式加载必清撤销栈 vs. 选中当前已打开的干净文档**：需在 `Design Notes` 明确精确判定条件，将其定义为“取消切换/保持当前文档”的幂等特例。
4. **历史选择 `Enter` 触发 `flush()` 与失败处理缺失**：需补齐 `flush()` 返回 `false` 时中止切换并在弹窗内联提示的分支。

---

## Findings

1. **位置**：`Code Map`、`Tasks & Acceptance`
   - **问题**：`src/main.ts` 快捷键守卫条件遗漏 `!historyModal.isOpen()`。
   - **修改建议**：补齐 `!historyModal.isOpen()`。

2. **位置**：`Code Map`、`Tasks & Acceptance`
   - **问题**：未列出对 `createPathModal` 的 `onConfirmed` 回调改造及 `{ cancellable: true }` 传参。
   - **修改建议**：维护 `pathModalMode`（`"initial" | "switch" | "recovery"`），分支处理正常切换与恢复模式。

3. **位置**：`I/O & Edge-Case Matrix`、`Design Notes`
   - **问题**：未规定历史弹窗 `Enter` 时 `flush()` 返回 `false` 的交互行为。
   - **修改建议**：中止 `readDocument` 与切换，在历史弹窗内联提示保存失败并在 `finally` 释放 `switchInProgress`。

4. **位置**：`Design Notes`
   - **问题**：`path-modal.ts` 的 `close()` 不会恢复编辑器焦点，正常切换确认后需显式恢复 `editor.focus()`。
   - **修改建议**：补充 `onConfirmed` 重置后恢复 `editor.focus()`。

5. **位置**：`Design Notes`
   - **问题**：选中当前已打开且干净的文档时直接关闭弹窗，需明确精确条件以消除与“必清撤销栈”的字面张力。
   - **修改建议**：明确条件并定义为保持当前文档的特例。
