以下从红队攻击视角对 Story 1.3 实施计划进行逐步推演与加固，并附具体 Findings。

### 攻击步骤与对应加固（Red Team）

1. **Step 1：在路径切换中利用 `config.json` 先行改写，诱发 `flush()` 报 `INVALID_PATH` 并导致旧文档无法落盘**
   - **加固**：在 `#pathBtn` / `Cmd/Ctrl+,` 触发时，若 `saveQueue.getState() !== "SaveFailed"`，必须在打开 `pathModal` 之前先执行 `await saveQueue.flush()`。
2. **Step 2：利用异步切换窗口期并发连击或继续输入，制造状态撕裂与按键静默丢失**
   - **加固**：在 `src/main.ts` 引入 `switchInProgress` 互斥锁；`loadExistingDocument(fullPath: string, content: string)` 同步 `latestContent` 与代次。
3. **Step 3：借历史列表选中当前脏文档时的“先读后刷”时序，用磁盘旧内容回滚编辑器**
   - **加固**：强制规定执行顺序为 `await saveQueue.flush()` -> `await client.readDocument(item.full_path)` -> `loadExistingDocument` + 更新编辑器与预览（若选中当前已打开且未脏的文档可直接关闭弹窗）。
4. **Step 4：在 `storage_dir` 植入目录伪装 `.md`、逃逸/悬空符号链接或非 UTF-8 文件，污染列表并触发未映射错误**
   - **加固**：`list_documents_in` 过滤非常规文件与目录，并对符号链接执行 `fs::canonicalize` 校验其父目录等于 `canonical_dir`；`read_document_in` 使用 `symlink_metadata` 拦截悬空符号链接，将 `NotFound` 映射为 `FILE_NOT_FOUND`、非 UTF-8/不可读映射为 `FILE_READ_FAILED`。
5. **Step 5：通过恶意文件名在 `history-modal.ts` 实施 DOM XSS，及用 IME/空列表边界破坏键盘导航**
   - **加固**：一律使用 `textContent` 渲染文件名与搜索词；过滤变更时重置 `selectedIndex = 0`；忽略 `event.isComposing` 与空列表按键；关闭后恢复 `editor.focus()`。
6. **Step 6：在未解锁态或已有弹窗叠层下触发全局快捷键，导致空指针或双弹窗冲突**
   - **加固**：全局快捷键严格校验 `unlocked && !closeInProgress && !switchInProgress && !modal.isOpen() && !document.getElementById("discardScrim")`，且匹配 `(e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey`；`destroy()` 中清理监听器与 `historyModal`。

---

## Findings

1. **位置**：`Design Notes`（Path switch vs. failure recovery）与 `Code Map`（`src/main.ts`）
   - **问题**：未约束 `Path Switch` 中 `saveQueue.flush()` 必须在打开 `pathModal` 之前执行，导致 `onConfirmed` 时 `config.json` 已被改写而触发 `INVALID_PATH`。
   - **修改建议**：在 `Design Notes` 明确前置 `flush()` 时序。

2. **位置**：`Code Map`（`src/workspace/save-queue.ts`）
   - **问题**：`loadExistingDocument(fullPath)` 缺少 `content` 参数导致 `latestContent` 残留；`getState()` 已存在无需新增。
   - **修改建议**：改为 `loadExistingDocument(fullPath, content)` 并移除“新增 `getState()`”。

3. **位置**：`I/O & Edge-Case Matrix` & `Code Map`（`src/main.ts`）
   - **问题**：缺少 `switchInProgress` 锁、弹窗/未解锁态快捷键互斥约束、严格 `flush() -> readDocument() -> loadExistingDocument()` 顺序及 `destroy()` 清理。
   - **修改建议**：在 `Design Notes` 与 `Tasks` 补全。

4. **位置**：`Code Map`（`src-tauri/src/config.rs`）与 `Tasks`
   - **问题**：未明确 `list_documents_in` 过滤 `.md` 同名目录与越界/悬空符号链接，未明确 `read_document_in` 的 `FILE_NOT_FOUND` 与 `FILE_READ_FAILED`（非 UTF-8/权限）映射。
   - **修改建议**：在 `Code Map` 与 `Tasks` 明确上述规则（注：`error.rs` 已包含相关 `ErrorCode`）。

5. **位置**：`Code Map`（`src/components/history-modal.ts`）与 `Tasks`
   - **问题**：缺少 `textContent` 防 XSS、IME `isComposing` 忽略、空列表边界与 `editor.focus()` 恢复。
   - **修改建议**：在 `Tasks` 补充上述约束。
