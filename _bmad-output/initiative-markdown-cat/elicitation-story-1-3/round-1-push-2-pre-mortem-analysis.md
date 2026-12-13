### Pre-mortem 复盘（假设 Story 1.3 验收失败）

Story 1.3 上线并进入集成测试后，表面上 `#newBtn`、`#historyBtn`、`#pathBtn` 都已亮起，但真实用户和端到端测试一跑就接连踩中了五处硬伤：

1. **第一步就炸在了“切换存储路径时先落盘旧文档”上**：`src/components/path-modal.ts` 在调用 `options.onConfirmed(saved)` **之前**就已经调用了 `client.validateAndSaveStorageDir(currentPath)`，直接把 `~/.markdown-cat/config.json` 改成了新目录。若 `onConfirmed` 再调用 `saveQueue.flush()` 试图把文档写回旧目录，Host Core 的 `validate_doc_path` 会立刻报错 `INVALID_PATH`，导致“配置已切、旧稿未存、新目录未重置”的撕裂状态。
2. **紧接着在“切换历史文档”和“快速连按”中出现状态串台**：`loadExistingDocument(fullPath)` 漏掉了清理 `debounceTimer`、同步 `docGeneration` / `lastSavedGeneration`、更新 `latestContent` 与清空 `lastErrorMessage`；且缺乏 `switchInProgress` 互斥锁、未解锁/弹窗态快捷键拦截与 `destroy()` 监听器注销。
3. **最后在“文件缺失报错”和“已有代码细节”上卡住验收**：`history-modal.ts` 缺少错误提示区域与失败保留弹窗机制；`save-queue.ts` 已存在 `getState()` 却被写成新增；`list_documents` / `read_document` 的字段与参数契约未在 `Code Map` 明确。

---

## Findings

1. **位置**：`Code Map` 及 `Design Notes`（“Path switch vs. failure recovery”）
   - **问题或缺失**：`path-modal.ts` 先保存 `config.json` 再回调 `onConfirmed`，在 `onConfirmed` 内 flush 旧目录必然触发 `INVALID_PATH`。
   - **建议修改**：在 `#pathBtn` / `Cmd/Ctrl+,` 打开 `pathModal` **之前**先执行 `await saveQueue.flush()`（`SaveFailed` 时直接走恢复模式），确认后区分恢复模式（`retryWithStorageDir`）与正常切换（`applyStorageConfig` + `allocateBlankFilename` + `resetDocument` + `editor.resetValue("")` + `preview.renderNow("")`）。

2. **位置**：`Code Map`（`src/workspace/save-queue.ts`）
   - **问题或缺失**：`getState()` 已存在无需新增；`loadExistingDocument` 缺少 `content` 参数及完整状态重置步骤。
   - **建议修改**：签名定为 `loadExistingDocument(fullPath: string, content: string)`，执行 `clearDebounce()`、`latestContent = content`、`docGeneration += 1`、`lastSavedGeneration = docGeneration`、`hasWrittenToDisk = true`、`needsExclusivePlacement = false`、`state = "Saved"`、`lastErrorMessage = null`、`emit()`。

3. **位置**：`Code Map`（`src/components/history-modal.ts`）& `I/O & Edge-Case Matrix`（`E01-REQ-13`）
   - **问题或缺失**：缺少内联错误提示区域与 `onSelect` 失败时保持弹窗打开、不卸载当前文档的约束。
   - **建议修改**：`history-modal.ts` 增加内联错误区域，`onSelect` 返回 Promise，仅在 `flush()` 与 `readDocument()` 均成功后才 `close()`。

4. **位置**：`Code Map`（`src/main.ts`）
   - **问题或缺失**：未显式要求在 `unlockWorkspace` 置 `disabled = false`、缺少快捷键前置守卫与 `switchInProgress` 锁、未要求在 `destroy()` 注销 `keydown` 监听与销毁 `historyModal`。
   - **建议修改**：在 `Code Map` 与 `Tasks` 补全上述要求。

5. **位置**：`Code Map`（`list_documents` / `read_document`）
   - **问题或缺失**：未明确 `DocumentListItem { filename, full_path, mtime_ms }`、`DocumentContent { filename, full_path, content, mtime_ms }` 与 `read_document(path: string)` 传入 `full_path`。
   - **建议修改**：在 `Code Map` 明确契约字段与参数。

6. **位置**：`Code Map`（`src/editor/cm-editor.ts`）& `Design Notes`
   - **问题或缺失**：未明确 `New` 和 `Path Switch` 重置为空白文档时需同步调用 `preview.renderNow("")` 与 `editor.focus()`。
   - **建议修改**：在 `Code Map`（`src/main.ts`）补全。
