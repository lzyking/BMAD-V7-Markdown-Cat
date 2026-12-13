### Second-Order Thinking 分析

1. **`cm-editor.ts` 新增 `resetValue(content)`**：跳过 `onChange` 后，调用方必须成对调用 `preview.renderNow(content)` 与 `editor.focus()`。
2. **`save-queue.ts` 新增 `loadExistingDocument(fullPath, content)`**：`hasWrittenToDisk = true` 确保打开磁盘 0 字节文件后编辑清空仍会写回该文件；依赖前置 `await saveQueue.flush()` 与 `switchInProgress` 锁。
3. **`#newBtn` / `Cmd/Ctrl+N`**：必须用 `try { ... } finally { switchInProgress = false; }` 包裹，防止 `allocateBlankFilename()` 异常导致死锁。
4. **`#historyBtn` / `Cmd/Ctrl+O`**：`flush()` 失败时需在弹窗内联报错；`historyModal.destroy()` 仅清理 DOM 与监听器，不触发 `onClose` / `editor.focus()`。
5. **`#pathBtn` / `Cmd/Ctrl+,`**：需显式引入 `pathModalMode` 区分 `"initial" | "switch" | "recovery"`；`switchInProgress` 仅锁定异步执行阶段，不在弹窗等待用户输入期间持有锁。
6. **`read_document_in`**：保持 `validate_doc_path` -> `symlink_metadata` -> `read_to_string` 顺序，准确区分 `INVALID_PATH` 与 `FILE_NOT_FOUND`。

---

## Findings

1. **位置**：`Code Map`（`src/main.ts`）与 `Design Notes`
   - **问题/缺失**：未说明如何区分 `pathModal` 的 `"switch"` 与 `"recovery"` 模式，也未明确 `switchInProgress` 锁仅包裹异步执行阶段。
   - **建议修改**：引入 `pathModalMode`（`"initial" | "switch" | "recovery"`）并在 `try/finally` 中管理 `switchInProgress`。

2. **位置**：`Code Map`（`src/main.ts`）
   - **问题/缺失**：快捷键守卫遗漏 `!historyModal.isOpen()` 且引用了不存在的 `!discardScrim`。
   - **建议修改**：明确为 `unlocked && !closeInProgress && !switchInProgress && !pathModal.isOpen() && !historyModal.isOpen() && !event.isComposing`。

3. **位置**：`Code Map`（`src/components/history-modal.ts`）与 `Design Notes`
   - **问题/缺失**：未定义选中历史条目时前置 `saveQueue.flush()` 失败的弹窗内联报错处理。
   - **建议修改**：`flush()` 返回 `false` 时在弹窗内联提示保存失败且不卸载当前文档，并在 `finally` 释放锁。

4. **位置**：`Code Map`（`src/components/history-modal.ts`）
   - **问题/缺失**：未区分 `close()` 与 `destroy()` 的焦点副作用，若 `destroy()` 复用 `close()` 会在销毁阶段误触发 `editor.focus()`。
   - **建议修改**：明确 `destroy()` 仅卸载 DOM 与监听，不触发 `onClose` 或 `editor.focus()`。

5. **位置**：`Design Notes`
   - **问题/缺失**：`"switch"` 模式下 `allocateBlankFilename()` 失败时需捕获并提示错误，避免界面目录与 `saveQueue` 路径静默不一致。
   - **建议修改**：补充异常处理说明。
