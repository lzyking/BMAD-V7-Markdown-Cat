# Round 2 — Push 3: Question the Question

- **Target**: `_bmad-output/initiative-markdown-cat/tickets/epic-01/tickets/story-dual-pane-live-editor-auto-naming-and-atomic-auto-save.md`
- **Method**: Question the Question (`premise`)

### 当前陈述的问题

这份 Story 1.2 草案把目标陈述为一个“功能清单拼接”问题：在遵守 Story 1.1 `config.json` 边界的前提下，分别实现可拖拽/双击重置的 CodeMirror 6 + `markdown-it` 双栏、30 ms 内完成 10k 字符实时预览、内存 `YYYYMMDD-HHMMSS.md` 自动命名、500 ms 防抖与关窗前原子写盘，以及 I/O 失败后的红标弹窗恢复。文档将编辑、渲染、命名、持久化与异常恢复拆成 6 条彼此并列的独立需求（`E01-REQ-06` ~ `E01-REQ-11`）来逐条定义和验收。

### 更本质的问题

对完全离线、无显式保存按钮的编辑器而言，真正决定 Story 1.2 成败的不是把 6 个子功能各自做出来，而是**在单文档生命周期内维护“内存文档状态（文档身份、递增 revision、dirty 标记）— 磁盘文件状态 — UI 反馈状态”三者之间的严格一致性，并在并发编辑、首次落盘、关窗阻塞与切目录恢复的边界条件下绝不丢稿、不错写**。

当前草案因按单条功能拆写，在跨需求的耦合状态机上存在明显断层：
1. **首次落盘与后续覆写的“文档身份绑定”断层**：`E01-REQ-09` 定义了首次写入原子递增 `-1`/`-2`，但未定义首次落盘成功后如何锁定目标路径使后续保存覆写同一文件，也未定义首次写入失败后通过 `E01-REQ-11` 切换目录时应如何重新判定命名与冲突。
2. **并发修订号与原子落盘队列的竞态**：`E01-REQ-10` 用 revision 匹配控制 `已自动保存` 文案，却未约束宿主层写盘串行化与每次写入的唯一临时文件名，慢 `fsync` 期间的连续输入仍可能造成临时文件互相覆盖或旧写覆盖新写。
3. **关窗 flush 与写失败保护的生命周期冲突**：`E01-REQ-10` 要求关窗前立即 flush，但未说明在 Tauri v2 中如何拦截关窗等待异步写盘完成，更未定义关窗 flush 失败（触发 `E01-REQ-11`）时是阻断关窗保护内存还是直接丢稿。
4. **局部契约模糊**：`splitRatio` 的存储数值格式、`markdown-it` 的禁用/净化二选一策略、以及 `Verification` 中冲突命名的断言本身存在歧义甚至自相矛盾。

### 如果解决更本质的问题，这份草案应如何重构

在不推翻既有模板结构（YAML frontmatter、`Description`、`Requirements`、`Invariants & Boundaries`、`Verification`、`References`、`Notes`）的前提下，草案应从“6 条孤立功能描述”重构为“围绕统一状态机与跨层契约的验收规格”：
- **Description**：从罗列组件与参数，改为明确“以单调递增 revision 与首次落盘身份绑定为核心的编辑-渲染-持久化闭环”。
- **Requirements（保留 `E01-REQ-06` ~ `11` 编号与既有前提）**：在各条中补齐跨模块状态契约——明确 `splitRatio` 类型与异常处理口径、锁定 `markdown-it` 安全渲染与 `rAF` 末帧兜底策略、补充首次落盘后的路径锁定与跨目录防覆盖规则、规定宿主层单文档串行写队列/唯一临时文件命名与关窗阻断策略。
- **Invariants & Boundaries**：除 `INV-5`/`INV-6` 与 `config.json` 字段保留外，补充“未完成关窗 flush 或处于未保存失败态时的关窗保护边界”及“供 Story 1.3 复用的命名 helper 精确职责边界”。
- **Verification**：修正有逻辑矛盾的命名测试期望，补齐 `config.json` 未知字段保留、慢写盘并发修改不乱序、清空内容后写回空文件、以及写失败时关窗不静默丢稿等可证伪的状态转换用例。

## Findings

1. **位置**：`## Requirements` -> `E01-REQ-06`（第 39 行）及 `## Verification`（第 57 行）
   - **存在的问题或缺失**：安全渲染同时写了“raw HTML disabled or sanitized”，允许两种截然不同的实现（完全转义原始 HTML vs 解析后白名单清洗），导致 `Verification` 第 57 行的“escapes/strips”也处于二义状态；同时危险协议仅举了 `javascript:` 一例，未明确允许或禁止的协议集合。此外，启动时 `splitRatio` 的数值格式（如 `25`–`75` 还是 `0.25`–`0.75`）未定义，且“超出范围 clamp”与“非法值 fallback 50%”混在一起。
   - **具体修改建议**：明确 `markdown-it` 采用 `html: false`（禁用原始 HTML 并转义输出）及链接协议白名单（如仅允许 `http:`/`https:`/`mailto:` 及相对/锚点链接，拦截 `javascript:`/`vbscript:`/`data:`/`file:` 等）；明确 `splitRatio` 在 `config.json` 中的数值类型与范围（如 `25`–`75` 的有限数字），并区分“合法数字越界 → clamp 至 `[25, 75]`”与“缺失或非有限数字 → fallback 至 `50`”。

2. **位置**：`## Requirements` -> `E01-REQ-08`（第 41 行）及 `## Verification`（第 56 行）
   - **存在的问题或缺失**：“within 30 ms”与“coalescing rapid updates (e.g., via `requestAnimationFrame`) when larger or complex documents exceed the frame budget”缺少可测试的判定与兜底契约：未界定何时触发合并，也未保证在持续快速输入后停止时，合并机制不会吞掉最后一次变更快照。
   - **具体修改建议**：明确 10,000 字符混合 GFM 文档的 30 ms 指标覆盖从 `EditorView.updateListener` 到预览区 DOM 更新完成；补充“同一帧内多次输入仅渲染最新文档快照，且输入停止后必在下一帧完成最终快照渲染”，并在 `Verification` 中增加连续快打停笔后预览与源码内容一致的检查。

3. **位置**：`## Requirements` -> `E01-REQ-09`（第 42 行）
   - **存在的问题或缺失**：
     1) 缺少**首次写入成功后的身份绑定**语义：首次落盘确定 `YYYYMMDD-HHMMSS.md` 或 `...-1.md` 后，未声明后续自动保存直接覆写该已绑定路径（而不是再次生成时间戳或递增后缀）。
     2) “resolve collisions atomically on first write”未约束无 TOCTOU 竞态的文件系统原语（若先 `exists()` 再 `rename()` 仍可能在并发时覆写）。
     3) “reusable naming helper is invoked by Story 1.3 `New`”未划定 helper 的边界（仅生成本地时间戳基名，还是包含磁盘冲突探测与编辑器状态重置）。
   - **具体修改建议**：补充“首次原子落盘成功后即把该最终路径绑定为当前文档的持久化目标，后续保存直接覆写该路径”；要求首次命名冲突探测与创建使用原子独占机制（如 `create_new(true)` 占位或无覆盖重命名）；明确供 Story 1.3 复用的 helper 仅负责“生成 `YYYYMMDD-HHMMSS` 基名及目录内无竞态首次目标路径解析”。

4. **位置**：`## Requirements` -> `E01-REQ-10`（第 43 行）及 `## Verification`（第 59 行）
   - **存在的问题或缺失**：
     1) **并发写盘竞态**：仅规定 UI 根据 revision 匹配更新 `已自动保存`，未要求宿主层对同一文档的写盘串行化或每次使用唯一隐藏临时文件名（如 `.{stem}.{seq}.tmp`），慢 `fsync` 期间若触发下一次写盘会导致临时文件互相踩踏或旧内容覆盖新内容。
     2) **关窗 flush 与失败保护缺失**：未明确由宿主层拦截窗口关闭事件（`CloseRequested`）等待 dirty 内容原子写盘完成，也未规定当关窗前 flush 失败时必须阻断关窗并进入 `E01-REQ-11` 红色徽标恢复流程（否则会直接关闭并丢失内存内容）。
     3) **状态反馈初始态不明确**：未说明启动空白未编辑时状态栏不应误显示 `已自动保存`。
   - **具体修改建议**：在 `E01-REQ-10` 中增加宿主层单文档串行写队列（合并待写最新 revision）与每次写入独立隐藏非 `.md` 临时文件约束；明确关窗时若存在未落盘修改则拦截关闭执行 flush，成功后再放行关闭，失败则阻断关闭并触发 `E01-REQ-11`；补充空白初始态与清空已保存内容后写回 0 字节 `.md` 的状态变化描述。

5. **位置**：`## Requirements` -> `E01-REQ-11`（第 44 行）
   - **存在的问题或缺失**：点击红标打开 Story 1.1 路径弹窗并确认新目录后，立即写入内存内容时未定义文件名冲突与失败闭环规则：若文档此前已在旧目录落盘过、或新目录中恰好存在同名 `YYYYMMDD-HHMMSS.md`，直接覆写会造成数据损坏；此外，弹窗打开期间用户若继续编辑或最终取消弹窗/新目录仍不可写，行为均未界定。
   - **具体修改建议**：补充“确认新目录后，读取当前最新内存快照与 revision 立即执行原子写盘；若新目录中目标文件名已存在（或尚未完成过首次落盘），按 `E01-REQ-09` 原子递增 `-1`/`-2` 防覆盖并重新绑定目标路径；若弹窗取消或再次写失败，则保持内存内容与红色失败徽标”。

6. **位置**：`## Verification` 表格（第 55、58–60 行）
   - **存在的问题或缺失**：
     1) 第 58 行输入条件写“when `...-1.md` exists”，期望输出却写了“sequential `YYYYMMDD-HHMMSS.md`, `...-1.md`, `...-2.md` created”，逻辑自相矛盾（若 `...-1.md` 已存在，连续生成不应再产出 `...-1.md`，而应跳过它）。
     2) 第 55 行仅验证“without dropping `storagePath`”，未覆盖 `Invariants & Boundaries` 第 49 行要求的“preserving all existing and unknown fields”。
     3) 表格缺少对 `E01-REQ-10`“清空已写内容后仍原子落盘”以及“写失败状态下触发关窗不丢稿”的验证项。
   - **具体修改建议**：修正第 58 行用例（例如预设 `YYYYMMDD-HHMMSS.md` 与 `...-1.md` 已存在时，3 次同秒首次写入依次生成 `...-2.md`、`...-3.md`、`...-4.md`）；在第 55 行增加 `config.json` 自定义未知字段保留断言；在 `E01-REQ-10`/`11` 验证行补充“清空后 500 ms 落盘为空文件”与“红标失败态点关窗被阻断且内存保留”的检查。
