### 精简清单（What to remove）

- **移除 `Code Map` 中的硬编码行号（`L346–423`、`L17–25`、`L71–82`、`L200–233`）**：失去静态行号索引，换取修改代码后计划不失效，直接用符号名定位更稳定。
- **移除 `Code Map` 中与 `Boundaries & Constraints` 和 `I/O & Edge-Case Matrix` 重复的微逻辑展开**：换取文件地图聚焦模块边界与接口契约。
- **移除 `Code Map` 中 `src/main.ts` 冗余的 `!discardScrim` 引用**：换取消除不存在的变量引用并补齐 `!historyModal.isOpen()`。
- **移除 `Tasks & Acceptance -> Execution` 末尾冗余的 `Satisfies/Completes` 追溯短语**：换取执行清单干练可读。
- **移除 `Verification` 中的 `Manual checks (if no CLI)` 小节**：本仓库具备完整的 Rust 与 Vitest CLI 测试。

---

## Findings

1. **位置：`Code Map` -> `src/main.ts`**
   - **问题**：快捷键守卫条件遗漏 `!historyModal.isOpen()`，且引用了不存在的 `!discardScrim` 变量。
   - **建议修改**：改为 `unlocked && !closeInProgress && !switchInProgress && !modal.isOpen() && !historyModal.isOpen()`。

2. **位置：`Code Map` -> `src/main.ts`**
   - **问题**：`Code Map` 未体现需要区分 `pathModal` 的“恢复模式”与“正常切换模式”。
   - **建议修改**：补充说明 `pathModalMode` 区分恢复模式与正常路径切换。

3. **位置：`I/O & Edge-Case Matrix`（`E01-REQ-13`）与 `Design Notes`**
   - **问题**：未说明在历史弹窗中按 `Enter` 执行 `flush()` 失败时的行为，且同文档跳过重载缺少精确条件。
   - **建议修改**：明确 `flush()` 失败时中止切换并在弹窗内联提示；同文档条件精确为 `item.full_path === saveQueue.getFullPath() && !saveQueue.needsFlush() && saveQueue.getState() !== "SaveFailed"`。

4. **位置：`Code Map`**
   - **问题**：包含 `L346–423` 等硬编码行号，易因编辑漂移。
   - **建议修改**：移除硬编码行号，改为符号名定位。
