# Elicitation Report — Story 1.3 Plan

Target: `_bmad-output/initiative-markdown-cat/tickets/epic-01/tickets/story-minimal-topbar-new-quick-open-history-and-path-switch-plan.md`

## Round 1

### Push Files
- `round-1-push-1-edge-case-sweep.md`
- `round-1-push-2-pre-mortem-analysis.md`
- `round-1-push-3-red-team.md`

### Set-Aside Findings
- **修改 `src-tauri/src/error.rs`（Red Team #4 部分）**：经核查当前代码库，`src-tauri/src/error.rs` 已包含 `FILE_NOT_FOUND` 与 `FILE_READ_FAILED` 枚举，无需改动该文件。

### Proposed Revision

1. **Path Switch 前置 `flush()` 时序与 `SaveFailed` 一键抢救**（驱动：Pre-mortem #1、Edge Case Sweep #5、Red Team #1）
   - **位置**：`I/O & Edge-Case Matrix`（E01-REQ-14）与 `Design Notes`（Path switch vs. failure recovery）
   - **修订前**：在 `onConfirmed` 中根据 `getState() === "SaveFailed"` 区分恢复或先 flush 再切换；I/O 矩阵写 flush 失败阻塞切换。
   - **修订后**：触发 `#pathBtn` / `Cmd/Ctrl+,` 时，若 `saveQueue.getState() !== "SaveFailed"`，**在打开 `pathModal` 之前**先执行 `await saveQueue.flush()`；若 `flush()` 成功则正常打开 `pathModal`（确认后 `applyStorageConfig` -> `allocateBlankFilename` -> `resetDocument` -> `editor.resetValue("")` -> `preview.renderNow("")`）；若 `flush()` 失败并转入 `SaveFailed`，直接以恢复模式打开 `pathModal` 以便用户在新目录执行 `retryWithStorageDir` 抢救内存内容。

2. **文档切换时重置 CodeMirror Undo 历史栈**（驱动：Edge Case Sweep #1、Pre-mortem #6）
   - **位置**：`Code Map`（`src/editor/cm-editor.ts`）与 `Design Notes`（Silent editor updates）
   - **修订前**：`setValue(content, silent?: boolean)` 仅跳过 `onChange`。
   - **修订后**：新增 `resetValue(content: string)`（重建 `EditorState` 清空 `history()` 撤销栈且不触发 `onChange`），防止新建或打开文档后按 `Cmd/Ctrl+Z` 误撤回上一篇文档内容。

3. **补全 `saveQueue.loadExistingDocument(fullPath, content)` 契约并移除冗余 `getState()`**（驱动：Pre-mortem #2、Edge Case Sweep #2、Red Team #2）
   - **位置**：`Code Map`（`src/workspace/save-queue.ts`）与 `Tasks`
   - **修订前**：`loadExistingDocument(fullPath)` 仅设 `hasWrittenToDisk = true`、`needsExclusivePlacement = false`、`Saved`，并提出新增 `getState()`。
   - **修订后**：移除“新增 `getState()`”（已存在）；明确 `loadExistingDocument(fullPath: string, content: string)` 执行 `clearDebounce()`、`currentFullPath = fullPath`、`latestContent = content`、`docGeneration += 1`、`lastSavedGeneration = docGeneration`、`hasWrittenToDisk = true`、`needsExclusivePlacement = false`、`state = "Saved"`、`lastErrorMessage = null` 与 `emit()`。

4. **完善 `list_documents_in` 与 `read_document_in` 文件系统边界与 DTO 契约**（驱动：Pre-mortem #5、Edge Case Sweep #4、Red Team #4）
   - **位置**：`Code Map`（`src-tauri/src/config.rs`）、`I/O & Edge-Case Matrix`（INV-6）与 `Tasks`
   - **修订前**：仅说明扫描顶层非隐藏 `.md` 与复用 `validate_doc_path`。
   - **修订后**：明确 `DocumentListItem { filename, full_path, mtime_ms }`、`DocumentContent { filename, full_path, content, mtime_ms }` 与 `read_document(path: string)` 传入 `full_path`；`list_documents_in` 跳过目录（含 `foo.md` 目录）及悬空/越界符号链接；`read_document_in` 使用 `symlink_metadata` 拦截悬空链接，将 `NotFound` 映射为 `FILE_NOT_FOUND`，将非 UTF-8（`InvalidData`）及权限拒绝映射为 `FILE_READ_FAILED`。

5. **补全 `history-modal.ts` 错误处理、XSS 防护、IME 与键盘导航边界**（驱动：Pre-mortem #3、Edge Case Sweep #3/#6、Red Team #5）
   - **位置**：`Code Map`（`src/components/history-modal.ts`）与 `Tasks`
   - **修订后**：使用 `textContent` 渲染文件名与提示文案（禁止 `innerHTML`）；增加内联错误区，在 `listDocuments()` 或 `readDocument()` 失败时展示错误且保持弹窗打开、不卸载当前文档；忽略 `event.isComposing`；过滤变更重置 `selectedIndex = 0`、空列表短路 `↑`/`↓`/`Enter`、`scrollIntoView`、相对时间 `diff <= 0` 显示 `刚刚`；关闭后恢复 `editor.focus()`；丢弃弹窗关闭后才返回的过期 `listDocuments()` 结果。

6. **补全 `main.ts` 按钮启用、切换互斥锁、快捷键守卫、`flush -> read` 时序与销毁清理**（驱动：Pre-mortem #2/#4、Edge Case Sweep #3、Red Team #2/#3/#6）
   - **位置**：`Code Map`（`src/main.ts`）、`Design Notes` 与 `Tasks`
   - **修订后**：`unlockWorkspace` 显式设置 `#newBtn`/`#historyBtn`/`#pathBtn` `disabled = false`；引入 `switchInProgress` 锁防止并发切换；打开历史严格按 `flush() -> readDocument() -> loadExistingDocument()` 顺序（若选中当前已打开且未脏文档则直接关闭弹窗）；全局快捷键校验 `unlocked && !closeInProgress && !switchInProgress && !modal.isOpen() && !discardScrim` 及精确修饰键；`destroy()` 注销 `keydown` 监听并销毁 `historyModal`。

### Applied Decisions
- Revision 1 (Path Switch pre-modal `flush()` & `SaveFailed` recovery): **applied**
- Revision 2 (`cm-editor.ts` `resetValue` clearing undo stack): **applied**
- Revision 3 (`loadExistingDocument(fullPath, content)` & remove redundant `getState()`): **applied**
- Revision 4 (`list_documents_in` / `read_document_in` symlink/dir/UTF-8 boundaries & DTO contract): **applied**
- Revision 5 (`history-modal.ts` inline error, `textContent`, IME, keyboard & focus bounds): **applied**
- Revision 6 (`main.ts` button enable, `switchInProgress`, shortcut guards, `flush -> read`, `destroy()` cleanup): **applied**

## Round 2

### Push Files
- `round-2-push-1-subtraction.md`
- `round-2-push-2-consistency-check.md`
- `round-2-push-3-second-order-thinking.md`

### Proposed Revision

1. **修正 `main.ts` 快捷键守卫条件与 `pathModalMode` 双模式分流**（驱动：Subtraction #1/#2、Consistency Check #1/#2、Second-Order #1/#2）
   - **位置**：`Code Map`（`src/main.ts`）、`Tasks` & `Design Notes`
   - **修订前**：守卫条件含不存在的 `!discardScrim` 且遗漏 `!historyModal.isOpen()`；未在 `Code Map` / `Tasks` 体现 `createPathModal` 的 `onConfirmed` 双模式改造与 `{ cancellable: true }`。
   - **修订后**：守卫条件精确为 `unlocked && !closeInProgress && !switchInProgress && !modal.isOpen() && !historyModal.isOpen()`（并忽略 `event.isComposing`）；引入 `pathModalMode: "initial" | "switch" | "recovery"` 分支 `onConfirmed` 逻辑，`switch` 模式以 `{ cancellable: true }` 打开并在确认后恢复 `editor.focus()`（若 `allocateBlankFilename()` 失败则捕获并提示错误）；`switchInProgress` 仅用 `try/finally` 包裹异步切换阶段，不在弹窗等待期间持锁。

2. **补齐历史弹窗 `flush()` 失败内联报错、同文档幂等条件与 `destroy()` 无焦点副作用**（驱动：Subtraction #3、Consistency Check #3/#4/#5、Second-Order #3/#4）
   - **位置**：`Code Map`（`src/components/history-modal.ts`）& `Design Notes`
   - **修订前**：未说明历史弹窗按下 `Enter` 时 `flush()` 失败的处理；未区分 `close()` 与 `destroy()` 的焦点副作用；同文档免重载缺少精确条件。
   - **修订后**：`flush()` 返回 `false` 时在 `historyModal` 内联横幅提示保存失败并中止切换；`destroy()` 仅清理 DOM 与事件监听，不触发 `onClose` / `editor.focus()`；同文档免重载精确为 `item.full_path === saveQueue.getFullPath() && !saveQueue.needsFlush() && saveQueue.getState() !== "SaveFailed"`（视为取消切换，保持光标与撤销栈）。

3. **精简 `Code Map`、`Tasks` 与 `Verification` 冗余描述并移除硬编码行号**（驱动：Subtraction #4）
   - **位置**：`Code Map`、`Tasks & Acceptance`、`Verification`
   - **修订前**：`Code Map` 含 `L346–423` 等硬编码行号，`Tasks` 末尾含冗余追溯短语，`Verification` 含 `Manual checks (if no CLI)`。
   - **修订后**：移除硬编码行号与冗余短语，移除 `Manual checks (if no CLI)`，保持计划精炼聚焦。

### Applied Decisions
- Revision 1 (`main.ts` shortcut guard, `pathModalMode`, `switchInProgress` `try/finally`): **applied**
- Revision 2 (`history-modal.ts` `flush()` error banner, same-doc no-op condition, `destroy()` no focus side-effect): **applied**
- Revision 3 (`Code Map` / `Tasks` / `Verification` subtraction cleanup): **applied**
