### 边界输入扫描表（Edge Case Sweep）

| 边界场景 / 极端输入 | 计划草案的处理方式 | 状态 |
|---|---|---|
| 空存储目录（0 个 `.md` 文件） | `history-modal` 显示空状态文案 | ✅ 已覆盖 |
| 搜索无匹配（0 项结果） | 显示无匹配提示 + `清空搜索` 按钮 | ✅ 已覆盖 |
| 历史列表中存在未保存/0 字节的 `BlankNew` | `BlankNew` 不落盘，不会出现在 `list_documents` 中 | ✅ 已覆盖 |
| 路径穿越 / 隐藏文件 / 非 `.md`（如 `../secret.md`、`.hidden.md`） | `read_document` 复用 `validate_doc_path` 拒绝并返回 `INVALID_PATH` | ✅ 已覆盖 |
| 历史列表中的文件在点击打开前已被外部删除 | `read_document` 返回 `FILE_NOT_FOUND`，前端报错且不卸载当前文档 | ✅ 已覆盖 |
| 切换文档后按 `Cmd/Ctrl+Z`（Undo 历史泄漏） | **未处理**：`cm-editor.ts` 使用 `history()`，`setValue(content, true)` 仅跳过 `onChange`，未重置编辑历史，按撤销会回退到上一篇文档内容并触发保存 | ❌ 失败 |
| `loadExistingDocument` 后的内部状态同步 | **不完整**：`Code Map` 仅写设置 `hasWrittenToDisk = true`、`needsExclusivePlacement = false`、`Saved`，未重置 `latestContent`、`docGeneration`/`lastSavedGeneration` 及清理 `debounceTimer` | ❌ 失败 |
| 非 UTF-8 编码或损坏的 `.md` 文件 | **未明确**：`Verification` 提及 UTF-8 read，但 I/O 矩阵与 `Code Map` 未定义非 UTF-8 文件的错误码与前端提示 | ⚠️ 缺失 |
| 顶层目录存在名为 `foo.md` 的子目录或指向目录外的 symlink | **未明确**：`list_documents_in` 仅描述“扫描顶层非隐藏 `.md`”，未明确过滤目录及逃逸出 `canonical_dir` 的符号链接 | ⚠️ 缺失 |
| 文件权限不可读（`chmod 000`） | **未明确**：仅处理了 `INVALID_PATH` 和 `FILE_NOT_FOUND`，未说明读权限拒绝时的错误码与当前文档保护 | ⚠️ 缺失 |
| `list_documents` 失败（如运行期目录被删/不可读） | **未处理**：打开 `history-modal` 时若 IPC 抛错，无错误展示或降级处理说明 | ❌ 缺失 |
| 模态框已打开或未解锁（`!unlocked`）时按 `Cmd/Ctrl+N/O/,` | **未处理**：未约束全局快捷键需在 `unlocked && 无其他模态框/关闭确认弹窗` 时才生效，可能导致绕过禁用或弹窗叠加 | ❌ 失败 |
| 中文/IME 组合输入（`isComposing`）时在搜索框按 `Enter`/`Esc` | **未处理**：未要求检查 `event.isComposing`，会导致拼音确认上屏时误打开高亮文档 | ❌ 失败 |
| 异步 `flush()` 期间连击按钮或同时触发切换/关闭 | **未处理**：`main.ts` 仅有关闭锁 `closeInProgress`，无文档/路径切换互斥锁，并发操作会造成状态竞态 | ❌ 失败 |
| 历史列表超长文件名 / HTML 特殊字符 / `mtime_ms` 异常（0 或未来时间） | **未明确**：未说明文件名 HTML 转义（防 XSS）、省略截断及异常时间戳的相对时间兜底 | ⚠️ 缺失 |
| 0 项或 1 项列表按 `↑`/`↓`/`Enter`，以及超长列表滚动跟随 | **未明确**：未定义边界索引钳制/循环策略及 `scrollIntoView` 行为 | ⚠️ 缺失 |
| `Dirty` 状态下点 `#pathBtn` 时 `flush()` 失败（旧目录已失效） | **有歧义**：`I/O Matrix` 写“flush 失败阻塞切换”，但用户点 `#pathBtn` 本意可能是切到新目录抢救；`SaveFailed` 恢复路径与阻塞条件需对齐 | ⚠️ 歧义 |
| 历史列表中点击当前已打开的文档 | **未明确**：未说明是直接关闭弹窗还是先 flush 再重读刷新（重读会丢失光标位置） | ⚠️ 缺失 |

---

## Findings

1. **文档切换时 CodeMirror Undo 历史未清空（会跨文档串写）**
   - **位置**：`Code Map`（`src/editor/cm-editor.ts`）与 `Design Notes`
   - **问题**：`src/editor/cm-editor.ts` 启用了 `history()` 扩展，`setValue` 通过 `view.dispatch({ changes })` 替换全文。仅跳过 `onChange` 时，切换文档后按 `Cmd/Ctrl+Z` 仍会撤销回上一篇文档内容并触发写入。
   - **建议修改**：在 `cm-editor.ts` 为文档切换提供 `resetValue(content)`（重建 `EditorState` 清空撤销栈且不触发 `onChange`）。

2. **`saveQueue.loadExistingDocument` 状态重置不完整**
   - **位置**：`Code Map`（`src/workspace/save-queue.ts`）
   - **问题**：未同步 `latestContent`、`docGeneration` / `lastSavedGeneration`、`lastErrorMessage` 以及 `clearDebounce()`。
   - **建议修改**：明确 `loadExistingDocument(fullPath, content)` 需调用 `clearDebounce()`、更新 `currentFullPath` 与 `latestContent = content`、递增 `docGeneration` 并令 `lastSavedGeneration = docGeneration`、清空 `lastErrorMessage = null` 并 `emit()`。

3. **未约束快捷键的前置条件、模态框互斥与 IME 组合输入**
   - **位置**：`Code Map`（`src/components/history-modal.ts`、`src/main.ts`）及 `I/O & Edge-Case Matrix`
   - **问题**：缺少 `!unlocked` 与模态框互斥守卫、`event.isComposing` 忽略及 `switchInProgress` 互斥锁。
   - **建议修改**：全局快捷键校验 `unlocked`、无阻塞/确认弹窗与 `switchInProgress`；`history-modal.ts` 忽略 `event.isComposing`。

4. **`list_documents_in` 与 `read_document_in` 缺少文件系统异常边界定义**
   - **位置**：`Boundaries & Constraints`、`I/O & Edge-Case Matrix`、`Code Map`
   - **问题**：未明确过滤 `.md` 同名目录与越界符号链接，未明确非 UTF-8 / 权限拒绝映射到 `FILE_READ_FAILED`，以及 `listDocuments()` 失败时的弹窗错误展示。
   - **建议修改**：补充目录与符号链接过滤、`FILE_READ_FAILED` 映射及 `history-modal` 内联错误提示。

5. **`Dirty` 状态下触发 `#pathBtn` 切换路径时 `flush()` 失败的恢复闭环有歧义**
   - **位置**：`I/O & Edge-Case Matrix`（E01-REQ-14）与 `Design Notes`
   - **问题**：旧目录失效时前置 `flush()` 失败若直接阻断打开 `pathModal`，用户无法一步切到新目录抢救。
   - **建议修改**：明确前置 `flush()` 失败转入 `SaveFailed` 时，允许直接打开 `pathModal` 进入恢复模式执行 `retryWithStorageDir`。

6. **`history-modal` 列表边界、安全渲染与焦点恢复未定义**
   - **位置**：`Code Map`（`src/components/history-modal.ts`）
   - **问题**：缺少 `textContent` 防 XSS、相对时间 `diff <= 0` 兜底、空/单条列表按键边界、`scrollIntoView`、`editor.focus()` 恢复及当前文档选中处理。
   - **建议修改**：在 `Code Map` 与 `Tasks` 补充上述边界约定。
