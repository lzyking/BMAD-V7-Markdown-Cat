## 建议删减项（Subtraction）

- 删去 `Description` 中的 `24 px` 与 `--mc-*` 技术词 | 失去摘要中的像素与变量前缀提示 | 得到更聚焦用户可见价值的单句描述（具体规格已在 `DESIGN.md` 与 `Requirements` 中定义）
- 删去 `E02-REQ-06` 中的 `24 px`、`(including typing, New, or loading history)` 及 `(empty document displays 0 字 · 0 字符)` | 失去触发场景举例与空文档零值特例复述 | 得到更紧致的计数契约（`words` 与 `chars` 定义已唯一决定空文档为 `0 字 · 0 字符`，`Verification` 第 1 行已覆盖场景验证）
- 删去 `E02-REQ-07` 中的 `without wrapping`、`(not persisted to config.json)` 与 `and re-enabling preserves current scroll positions until the next scroll event` | 失去 CSS 不换行微约束、持久化文件名的同义重复及重开瞬间的静默说明 | 得到纯行为层需求（`session-only` 已排除持久化，`E02-REQ-08` 的 `WHEN either pane scrolls` 已保证无滚动事件不跳动）
- 删去 `E02-REQ-08` 中的 DOM 属性公式 `(scrollHeight > clientHeight)` / `ratio = clamp(src.scrollTop / (src.scrollHeight - src.clientHeight), 0, 1)` 与实现机制 `released asynchronously on the next animation frame (requestAnimationFrame)` | 失去对具体 DOM 属性名和 `rAF` 调度手段的绑定 | 得到不锁死技术实现、可由开发自由选型防循环守卫机制的需求表述
- 删去 `E02-REQ-09` 中的 `(including --mc-syntax-* consumed by CodeMirror 6 without remounting the editor)` | 失去对 `--mc-syntax-*` 子集及 CM6 不重挂载的二次提示 | 得到零重复的静态主题定义（`--mc-*` 已涵盖 `--mc-syntax-*`，无刷新切换已在 `E02-REQ-10` 约束）
- 删去 `E02-REQ-10` 中的 `(anchored downward from topbar / upward from statusbar, ...)` 锚定方向说明与 `keep both triggers synchronized` | 失去浮层展开方向的内联复述与触发器同步提示 | 得到更精炼的交互需求（锚定坐标已由 `DESIGN.md` 定义，单实例共享状态天然保持同步）
- 删去 `E02-REQ-11` 中的 `(preserving version, storage_dir, split_ratio)`，并将 `missing, malformed JSON, or theme is missing, non-string, empty, or unknown` 合并为 `missing, malformed, or unknown` | 失去与边界章节重复的字段列举及过细的类型枚举 | 得到无跨节重复的持久化与回退规则
- 删去 `E02-REQ-12` 中的 `leave existing StorageConfig fields and .md saveQueue untouched` | 失去在需求条文内对不动产边界的二次声明 | 得到更聚焦写盘失败恢复行为的条文（`Invariants & Boundaries` 已统一锁定 `StorageConfig` 与 `saveQueue`）
- 删去 `Verification` 表格中 `E02-REQ-08` 行的 `scrollHeight <= clientHeight` / `rAF-released guard`、`E02-REQ-12` 行的 `preserves StorageConfig & saveQueue`，以及表格末尾整段 `Verify: ...` 散文复述 | 失去实现级断言词与一段手工冒烟文字总结 | 得到与精简后需求一致、无冗余总结的验收矩阵

---

## Findings

1. **位置**：`Description`（第 37 行）
   - **问题或冗余点**：在摘要句中写入了 `24 px` 和 `--mc-*` 两个实现/样式细节，而 `DESIGN.md` 与 `Requirements` 已覆盖对应规格。
   - **具体删改建议**：删去 `24 px` 与 `--mc-*`，保留 `in the statusbar` 与 `three Antigravity themes`。

2. **位置**：`Requirements / E02-REQ-06`（第 41 行）
   - **问题或冗余点**：`(including typing, New, or loading history)` 只是“文档内容变更”的局部举例；`24 px` 重复布局尺寸；`(empty document displays 0 字 · 0 字符)` 可由计数公式直接推出，且与 `Verification` 第 1 行完全重复。
   - **具体删改建议**：删去上述两处括号补充及 `24 px`，仅保留 `WHEN document content changes, Statusbar shall update ...` 与 `words`/`chars` 口径定义。

3. **位置**：`Requirements / E02-REQ-07`（第 42 行）
   - **问题或冗余点**：`without wrapping` 属于 CSS 排版微细节（`white-space: nowrap`）；`(not persisted to config.json)` 与 `session-only` 同义重复；`and re-enabling preserves current scroll positions until the next scroll event` 在 `E02-REQ-08` 限定仅由 `scroll` 事件触发同步后属于冗余说明。
   - **具体删改建议**：删去上述三处修饰语，精简为 `via the session-only statusbar button`。

4. **位置**：`Requirements / E02-REQ-08`（第 43 行）与 `Verification / E02-REQ-08`（第 61 行）
   - **问题或冗余点**：过度约束浏览器实现细节——将 DOM 属性名（`scrollHeight > clientHeight`、`src.scrollTop / (src.scrollHeight - src.clientHeight)`）和特定异步释放机制（`released asynchronously on the next animation frame (requestAnimationFrame)`）写死在 Story 需求与验收条件中。
   - **具体删改建议**：在 `E02-REQ-08` 需求与 `Verification` 中移除 `scrollHeight`/`clientHeight`/`scrollTop` 公式与 `requestAnimationFrame`（`rAF`）绑定，改用行为描述（`both panes are scrollable`、`proportionally within [0, 1]`、`using an isSyncing guard`）。

5. **位置**：`Requirements / E02-REQ-09`（第 44 行）
   - **问题或冗余点**：`(including --mc-syntax-* consumed by CodeMirror 6 without remounting the editor)` 既重复了 `--mc-*` 变量族（`DESIGN.md` 已列出 `--mc-syntax-*`），又与 `E02-REQ-10` 的 `synchronously without reload` 重复，并提前绑定了 CodeMirror 6 内部挂载方式。
   - **具体删改建议**：删去整段括号内容，将无重挂载验证保留在 `Verification / E02-REQ-09` 即可。

6. **位置**：`Requirements / E02-REQ-10`（第 45 行）
   - **问题或冗余点**：`(anchored downward from topbar / upward from statusbar, ...)` 重复了 `DESIGN.md` 已定义的锚点规范（`top: 40px` / `bottom: 30px`）；`keep both triggers synchronized` 属于单实例全局状态下的自然结果，无需单列动作要求。
   - **具体删改建议**：删去锚定方向描述与 `keep both triggers synchronized`，在 `Verification / E02-REQ-10` 中引用 `anchors per DESIGN.md`。

7. **位置**：`Requirements / E02-REQ-11`（第 46 行）
   - **问题或冗余点**：`(preserving version, storage_dir, split_ratio)` 与 `Invariants & Boundaries` 的 `Must not change` 完全重复；`missing, malformed JSON, or theme is missing, non-string, empty, or unknown` 枚举过细且与 `Verification / E02-REQ-11` 重复。
   - **具体删改建议**：删去字段保留括号，并将回退条件合并为 `if the config or theme is missing, malformed, or unknown`。

8. **位置**：`Requirements / E02-REQ-12`（第 47 行）与 `Verification / E02-REQ-12`（第 65 行）
   - **问题或冗余点**：`leave existing StorageConfig fields and .md saveQueue untouched`（以及验收行中的 `preserves StorageConfig & saveQueue`）与 `Invariants & Boundaries` 节重复声明同一不变量边界。
   - **具体删改建议**：从 `E02-REQ-12` 正文及对应 `Verification` 行中删去该重复条款，统一由 `Invariants & Boundaries` 约束。

9. **位置**：`Verification` 表格下方 `Verify:` 段落（第 67 行）
   - **问题或冗余点**：整段 `Verify: Launch the app, ...` 只是对上方 7 行 `Verification` 表格的散文式复述，未提供任何额外验收标准或检查方法。
   - **具体删改建议**：整行删除。
