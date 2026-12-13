# Round 2 — Push 2: Pre-mortem Analysis

- **Target**: `_bmad-output/initiative-markdown-cat/tickets/epic-01/tickets/story-dual-pane-live-editor-auto-naming-and-atomic-auto-save.md`
- **Method**: Pre-mortem Analysis (`future`)

### Pre-mortem Analysis（上线失败后复盘视角）

Story 1.2 上线后，桌面端用户在高频写作与异常存储场景下陆续出现静默覆盖、关窗丢稿和布局配置错乱三类严重故障。按时间与因果顺序复盘如下：

1. **首次落盘发生同名覆盖与递增失控**：多窗口或快速新建场景下（以及自动化测试在同秒内连续触发 3 次首次写入），由于 `E01-REQ-09` 仅要求“首次写入时原子递增 `-1`/`-2`…”，而 `E01-REQ-10` 统一采用“同目录隐藏临时文件 + `fsync` + `rename`”落盘。在 macOS/Linux 上 `rename` 对已存在目标会直接静默覆盖，开发团队为避免覆盖又在 `rename` 前手写了 `exists()` 检查，结果并发写入产生 TOCTOU 竞态，导致先写完的文件被后写入的同名文件直接覆盖；同时因草案未明确“首次写入解析出的最终文件名必须回写并锁定到当前文档内存状态”，部分实现每次自动保存都重新走了一遍命名解析，造成同一文档不断生成 `-1`、`-2` 副本。
2. **分栏比例 `splitRatio` 启动即错乱，且与 `config.json` 并发写互相覆盖**：由于 `E01-REQ-06` 和 `E01-REQ-07` 全程使用百分比（`25%–75%`、`50%`）描述范围，却将配置字段命名为 `splitRatio`，前端与 Rust 宿主层在未约定数值标度（`0.25–0.75` 小数 vs `25–75` 百分数）的情况下各按理解实现，导致合法配置在启动校验时被误判越界并强制重置为 `50%`（或被钳位到边界）。此外，用户在快速拖拽分割线结束触发 `splitRatio` 写盘的同时触发 Story 1.1 路径弹窗修改 `storagePath`，因 `E01-REQ-06`/`07`/`11` 均要求“read-modify-atomic-write”但未约束宿主侧串行化/互斥锁，出现后写覆盖前写、丢失字段的现象；拖拽过程中鼠标移出窗口或触发 `pointercancel` 时也因仅绑定 `pointerup` 而卡死拖拽态。
3. **快速关窗丢稿与写失败无法拦截**：用户在最后一次敲击后 500 ms 内直接点击窗口关闭按钮，由于 `E01-REQ-10` 只写了“关窗前立即 flush”，既未说明 Rust 宿主层需拦截 `CloseRequested` 并等待 WebView 同步最新脏缓冲区，也未定义关窗 flush 遭遇 `ENOSPC`/只读目录失败时如何处理。实际运行中，WebView 在异步 `invoke` 完成前已被销毁，或关窗 flush 失败后窗口仍直接关闭，导致 `E01-REQ-11` 承诺的“保留内存内容并显示可点击红标”在最关键的关窗路径上彻底失效。
4. **写失败恢复路径下再次触发覆盖风险与状态误导**：当磁盘只读触发红标后，用户点击红标通过 Story 1.1 弹窗切换到一个已有旧笔记的新目录时，因 `E01-REQ-11` 未要求在新目录中重新执行 `E01-REQ-09` 的首次写入冲突检测，直接沿用旧文件名覆盖了新目录中的同名文件；同时，因 `E01-REQ-10` 未明确“启动空白态（尚未落盘）”的 UI 初始状态及 `EditorView.updateListener` 仅监听 `docChanged`，光标移动触发无效重渲染，空白启动或撤销回空时状态文案与实际磁盘状态不一致。

## Findings

1. **位置**：`Requirements / E01-REQ-09` 与 `E01-REQ-10`（及 `Verification / E01-REQ-09`）
   - **存在的问题或缺失**：
     1. `E01-REQ-09` 要求“首次写入时原子递增 `-1`/`-2`…”，但 `E01-REQ-10` 的写入原语是 `temp + fsync + rename`。在 POSIX/macOS/Linux 上 `rename` 会静默覆盖已存在目标，单靠 `exists()` + `rename()` 并非原子防覆盖；草案未区分“首次创建（禁止覆盖已有文件，需依赖原子排他创建/链接如 `create_new` 或非覆盖重命名语义）”与“后续保存（覆盖本文档已绑定的 `.md` 文件）”。
     2. 未明确首次写入一旦确定最终文件名（如 `...-1.md`），该文件名必须在内存中锁定给当前文档，后续自动保存直接覆写该文件而不再重新递增。
   - **具体修改建议**：在 `E01-REQ-09` 中补充：首次写入必须在目标目录内以原子排他语义（如原子占用未使用的目标文件名后再完成写入/替换，避免 POSIX `rename` 静默覆盖竞态）确定最终文件名，并在内存文档状态中锁定该已解析路径，供后续 `E01-REQ-10` 自动保存复用。

2. **位置**：`Requirements / E01-REQ-10`（及 `Verification / E01-REQ-10`）
   - **存在的问题或缺失**：
     1. “immediately before window close if dirty” 缺少 Tauri 生命周期与失败边界约束：编辑器缓冲区在 WebView（CodeMirror 6），写盘在 Rust Host Core，未明确需拦截关闭请求（如 `CloseRequested`）等待前端最新脏内容同步并完成原子写盘后才允许销毁窗口。
     2. 未定义**关窗 flush 失败**时的行为：若此时磁盘满或只读，是阻止关闭并展示 `E01-REQ-11` 红标保底，还是允许关闭？若直接关闭会违反 `E01-REQ-11`“保留内存内容”的保证。
     3. “including cleared empty content after prior edits” 与 `E01-REQ-09`“不创建 0 字节文件”在边界上存在歧义：若用户启动后输入字符、在首次 500 ms 落盘前又全部删空，是否应落盘 0 字节文件？
   - **具体修改建议**：在 `E01-REQ-10` 补充：(a) 关窗前需拦截关闭事件并同步 WebView 最新脏状态完成 flush；若 flush 失败则中止关闭并触发 `E01-REQ-11` 红标恢复流；(b) 明确“cleared empty content after prior edits”仅适用于该文档此前已成功落盘（或明确区分“未曾落盘的空白文档不写 0 字节”）。

3. **位置**：`Requirements / E01-REQ-11`（及 `Verification / E01-REQ-11`）
   - **存在的问题或缺失**：
     1. 当写失败后用户点击红标通过 Story 1.1 弹窗更换了新的有效目录，草案要求“immediately triggers an atomic write of the in-memory content”，但未说明若新目录中已存在同名 `YYYYMMDD-HHMMSS.md` 时是否重新执行 `E01-REQ-09` 的 `-1`/`-2`… 冲突检测（若尚未在该新目录落盘过，直接写入会覆盖他人文件）。
     2. 未说明用户打开 Story 1.1 路径弹窗后**取消/关闭弹窗**时的状态（应保持内存内容与红标不变，不清空编辑区）。
   - **具体修改建议**：在 `E01-REQ-11` 补充：确认新目录后若当前文档尚未在该目录建立对应文件，须按 `E01-REQ-09` 执行冲突解析后再原子写入；若用户取消路径弹窗，保持内存内容与红标状态不变。

4. **位置**：`Requirements / E01-REQ-06`、`E01-REQ-07` 与 `Invariants & Boundaries`（及 `Verification / E01-REQ-06 / 07`）
   - **存在的问题或缺失**：
     1. **`splitRatio` 数值标度与非法值定义缺失**：正文使用百分比（`25%–75%`、`50%`），但 JSON 字段名为 `splitRatio`，未明确持久化到 `~/.markdown-cat/config.json` 的值究竟是 `0.25–0.75`（默认 `0.5`）还是 `25–75`（默认 `50`），也未列举“malformed”的具体类型（如非数字、字符串、`null`、`NaN`/越界）。
     2. **`config.json` 并发写竞态**：`E01-REQ-06`/`07` 的 `splitRatio` 写盘与 `E01-REQ-11` 打开 Story 1.1 弹窗修改 `storagePath` 均对同一文件执行 read-modify-atomic-write，草案未要求宿主层对 `config.json` 读写加互斥锁/串行化队列。
     3. **拖拽释放边界**：`E01-REQ-06` 仅写 `on drag end (pointerup)`，未处理指针移出窗口或 `pointercancel`（需指针捕获或全局监听）。
   - **具体修改建议**：(a) 明确 `splitRatio` 的精确存储格式（例如 `0.25–0.75` 浮点数，默认 `0.5`，仅非有限数字/缺失时回退 `0.5`，越界数字钳位到 `[0.25, 0.75]`）；(b) 要求 Rust 宿主层通过单一串行队列/互斥锁执行所有 `~/.markdown-cat/config.json` 的 read-modify-atomic-write；(c) 拖拽结束覆盖 `pointerup` 与 `pointercancel`（配合 pointer capture）。

5. **位置**：`Requirements / E01-REQ-08` 与 `Verification / E01-REQ-08`
   - **存在的问题或缺失**：
     1. `Verification` 提到 `EditorView.updateListener` 到 DOM 的基准测试，但 `E01-REQ-08` 未限定仅在 `update.docChanged` 时触发 `markdown-it` 重渲染，若直接响应所有 CodeMirror 事务，光标移动、选区变化都会触发 10,000 字符全量重渲染，浪费主线程预算。
     2. “within 30 ms”与“coalescing rapid updates (e.g., via `requestAnimationFrame`)”在验收口径上未对齐：`rAF` 合批本身会引入最高约 16.6 ms 的调度等待，测试时若把 `rAF` 调度等待也计入单次解析耗时或未区分“连续输入合批后单帧提交 ≤ 30 ms”，QA 与开发容易产生判定分歧。
   - **具体修改建议**：在 `E01-REQ-08` 明确仅当文档内容变化（`docChanged`）时触发预览更新，并定义 30 ms 预算为“文档变更触发合批渲染到预览 DOM 更新完成”的端到端主线程耗时上限。

6. **位置**：`Requirements / E01-REQ-10`（状态反馈部分）与 `Verification / E01-REQ-10`
   - **存在的问题或缺失**：草案规定了编辑保存时的 `保存中…` → `已自动保存` 以及 revision 匹配校验，但未说明**启动后尚未输入任何内容（无文件落盘）时**以及**编辑中（500 ms 防抖等待期、尚未开始写盘）时**状态指示的初始/中间态，也未说明当一次写盘正在进行中又产生新编辑（`rev 2`）时，旧写盘完成后必须继续触发最新 revision 的写盘（不能丢弃挂起脏标记）。
   - **具体修改建议**：在 `E01-REQ-10` 补充：启动空白未落盘时不显示 `已自动保存`；若旧版本写盘进行期间产生新编辑，当前写盘结束后 UI 保持非“已保存”态并立即调度/执行最新 revision 的写盘，直到最新 revision 落盘成功才切为 `已自动保存`。

7. **位置**：`Requirements / E01-REQ-06`（安全约束）与 `Verification / E01-REQ-06 / 08 (Security)`
   - **存在的问题或缺失**：危险链接协议仅举例 `javascript:`，未明确对 `data:`（如 `data:text/html`）、`vbscript:` 等常见 XSS 协议的拦截要求，且“raw HTML disabled or sanitized”允许二选一却未对应不同的验证边界（若采用 sanitize 而非禁用 `html: false`，仅测 `<script>` 和 `onerror=` 不足以覆盖常见向量）。
   - **具体修改建议**：在 `E01-REQ-06` 明确禁用 `markdown-it` 原始 HTML（`html: false`）或使用白名单净化，并明确拦截 `javascript:`、`vbscript:` 及非安全 `data:` URI；在 `Verification` 安全用例中补充 `data:text/html` / `vbscript:` 校验。
