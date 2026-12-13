# Advanced Elicitation Report — Story 1.2

- **Target**: `_bmad-output/initiative-markdown-cat/tickets/epic-01/tickets/story-dual-pane-live-editor-auto-naming-and-atomic-auto-save.md`

## Round 1

- **Push 1 (Edge Case Sweep)**: `round-1-push-1-edge-case-sweep.md`
- **Push 2 (Assumption Audit)**: `round-1-push-2-assumption-audit.md`
- **Push 3 (Red Team)**: `round-1-push-3-red-team.md`

### Proposed Revision

1. **补充 `markdown-it` 安全渲染与分栏拖拽持久化（`Requirements -> E01-REQ-06`, `E01-REQ-07`）**
   - **Before**:
     - `- **E01-REQ-06 — Resizable dual-pane workspace:** Workspace UI shall render left CodeMirror 6 source and right markdown-it preview panes with a 25%–75% draggable divider.`
     - `- **E01-REQ-07 — Divider double-click reset:** WHEN the user double-clicks the split divider, Workspace UI shall reset the split ratio to 50% and persist it.`
   - **After**:
     - `- **E01-REQ-06 — Resizable dual-pane workspace:** Workspace UI shall render left CodeMirror 6 source and right markdown-it preview panes (raw HTML disabled or sanitized and dangerous URL schemes such as javascript: blocked) with a 25%–75% draggable divider, persisting the clamped splitRatio on drag end (pointerup) via read-modify-atomic-write to ~/.markdown-cat/config.json and clamping/falling back to 50% on invalid startup values.`
     - `- **E01-REQ-07 — Divider double-click reset:** WHEN the user double-clicks the split divider, Workspace UI shall reset the split ratio to 50% and persist splitRatio via read-modify-atomic-write to ~/.markdown-cat/config.json.`

2. **明确渲染超限降级策略（`Requirements -> E01-REQ-08`）**
   - **Before**:
     - `- **E01-REQ-08 (OKR-4) — Live preview latency:** WHEN typing in a 10,000-character document, markdown-it shall update the preview pane within 30 ms.`
   - **After**:
     - `- **E01-REQ-08 (OKR-4) — Live preview latency:** WHEN typing in a 10,000-character document, markdown-it shall update the preview pane DOM within 30 ms, coalescing rapid updates (e.g. via requestAnimationFrame) when larger or complex documents exceed the frame budget so source typing never stalls.`

3. **修复同秒递增命名、空文档落盘时机与 Story 1.3 边界（`Requirements -> E01-REQ-09`）**
   - **Before**:
     - `- **E01-REQ-09 — Blank new document auto-naming:** WHEN startup completes or New is triggered, Host Core shall assign a local YYYYMMDD-HHMMSS.md filename with -1 collision suffix.`
   - **After**:
     - `- **E01-REQ-09 — Blank new document auto-naming:** WHEN startup completes (or when the reusable naming helper is invoked by Story 1.3 New), Host Core shall assign a local YYYYMMDD-HHMMSS.md filename in memory without creating a 0-byte file on disk, and resolve collisions atomically on first write using sequential numeric suffixes (-1, -2, …) until unused.`

4. **补全原子写约束、关窗 flush、版本号校验与状态反馈（`Requirements -> E01-REQ-10`）**
   - **Before**:
     - `- **E01-REQ-10 (OKR-5) — Debounced atomic auto-save:** WHEN editing pauses for 500 ms, Host Core shall atomically write the .md file via temp file, fsync, and rename.`
   - **After**:
     - `- **E01-REQ-10 (OKR-5) — Debounced atomic auto-save:** WHEN editing pauses for 500 ms (or immediately before window close if dirty, including cleared empty content after prior edits), Host Core shall atomically write the .md file via a same-directory hidden non-.md temp file, fsync, and rename; Workspace UI shall display 保存中… → 已自动保存 only when the completed revision matches the latest edit revision.`

5. **补全通用写失败处理与点击恢复闭环（`Requirements -> E01-REQ-11`）**
   - **Before**:
     - `- **E01-REQ-11 — Write-failure recovery status:** IF auto-save fails due to missing or read-only storage, THEN Workspace UI shall show a clickable failure badge preserving memory content.`
   - **After**:
     - `- **E01-REQ-11 — Write-failure recovery status:** IF auto-save fails due to any storage I/O error (missing folder, read-only permission, ENOSPC, or file lock), THEN Workspace UI shall preserve memory content and show a clickable red failure badge; clicking it opens the Story 1.1 path modal, and confirming a valid folder immediately triggers an atomic write of the in-memory content and clears the badge.`

6. **补充 `config.json` 共享边界声明（`Invariants & Boundaries`）**
   - **Before**:
     - `- Must not change: ~/.markdown-cat/config.json path validation and startup modal behavior from story 1.`
   - **After**:
     - `- Must not change: ~/.markdown-cat/config.json path validation and startup modal behavior from story 1 (Story 1.2 may only read/update splitRatio while preserving all existing and unknown fields).`

7. **对齐与补全验收矩阵及端到端检查清单（`Verification`）**
   - **Before**:
     - 现有 `E01-REQ-06 / 07`、`E01-REQ-08`、`E01-REQ-09`、`E01-REQ-10`、`E01-REQ-11` 5 行与第 61 行 `Verify:` 总结。
   - **After**:
     - `E01-REQ-06 / 07`: 增加“启动读取畸形/越界比例回退 50% 或钳位至 25%–75%，且保存不丢弃 `storagePath`”验证。
     - `E01-REQ-08`: 明确测试夹具为包含标题、嵌套列表、表格与代码块的 10,000 字符混合 Markdown，测量终点覆盖预览 DOM 更新完成 ≤ 30 ms。
     - 新增 `E01-REQ-06 / 08 (Security)`: 输入 `<script>`、`onerror=` 与 `javascript:` 链接，验证脚本不执行且危险协议被拦截。
     - `E01-REQ-09`: 扩展为目录中已存在主文件与 `-1.md` 时生成 `-2.md` 且不覆盖既有文件，且启动未输入不产生 0 字节文件。
     - `E01-REQ-10`: 补充同目录隐藏临时文件检查、保存中继续输入不误标 `已自动保存`、以及停笔 < 500 ms 关窗 flush 不丢字。
     - `E01-REQ-11`: 补充点击弹窗选定新目录后立即原子落盘并消除红标。
     - `Verify:` 总结行补充“同秒命名冲突递增后缀”与“写失败红标及点击弹窗恢复”。

### Set-Aside Findings

- **POSIX 父目录 `fsync` 系统调用要求**（源自 Red Team Step 2）：属于底层 Rust 原子写库/系统调用实现细节，已在 `AD-5` 与 `fsync` 语义中由实现层处理，不在 Story 需求层过度规定（如需强制写入可在应用时单列）。

### Decisions

- None（所有冲突与边界均已收敛至上述修订建议，待用户确认应用）。

### Resolution

- Change 1 (`E01-REQ-06`, `E01-REQ-07`): **applied**
- Change 2 (`E01-REQ-08`): **applied**
- Change 3 (`E01-REQ-09`): **applied**
- Change 4 (`E01-REQ-10`): **applied**
- Change 5 (`E01-REQ-11`): **applied**
- Change 6 (`Invariants & Boundaries`): **applied**
- Change 7 (`Verification`): **applied**

---

## Round 2

- **Push 1 (Subtraction)**: `round-2-push-1-subtraction.md`
- **Push 2 (Pre-mortem Analysis)**: `round-2-push-2-pre-mortem.md`
- **Push 3 (Question the Question)**: `round-2-push-3-question-the-question.md`

### Proposed Revision

1. **锁定 `markdown-it` 安全策略、精确 `splitRatio` 标度与 `config.json` 串行写（`Requirements -> E01-REQ-06, E01-REQ-07`）**
   - **Before**:
     - `E01-REQ-06` 允许 `raw HTML disabled or sanitized`，仅列举 `javascript:`，未明确 `splitRatio` 是 `0.25–0.75` 还是 `25–75`，仅写 `pointerup`，且 `E01-REQ-07` 重复写了 `read-modify-atomic-write` 机制。
   - **After**:
     - `E01-REQ-06` 锁定 `markdown-it` 使用 `html: false`（禁用原始 HTML）及链接协议白名单（仅允许 `http:`、`https:`、`mailto:` 及相对/锚点链接，拦截 `javascript:`/`vbscript:`/`data:`）；明确 `splitRatio` 以 `0.25–0.75` 有限浮点数存储（默认 `0.5`，越界数字钳位至 `[0.25, 0.75]`，缺失或非有限数字回退 `0.5`）；拖拽结束覆盖 `pointerup` 与 `pointercancel`；所有 `config.json` 读写在宿主层串行执行。`E01-REQ-07` 精简为重置 `splitRatio` 至 `0.5` 并持久化。

2. **清理 `E01-REQ-08` 歧义术语并限定 `docChanged` 触发与末帧必达（`Requirements -> E01-REQ-08`）**
   - **Before**:
     - `coalescing rapid updates (e.g., via requestAnimationFrame) when larger or complex documents exceed the frame budget so source typing never stalls.`
   - **After**:
     - 限定仅在 `docChanged` 时触发预览更新；删除未定义的 `frame budget` 与实现举例，明确快速连续输入时合并中间渲染并在停笔后保证最终快照完成 DOM 更新（10k 字符基准 ≤ 30 ms）。

3. **补全首次落盘路径绑定、原子排他防覆盖与纯净边界（`Requirements -> E01-REQ-09`）**
   - **Before**:
     - 包含 `(or when the reusable naming helper is invoked by Story 1.3 New)`，且未说明首次写入如何防止 POSIX `rename` 静默覆盖及后续保存是否锁定该路径。
   - **After**:
     - 移除对 Story 1.3 UI 入口的耦合引用（仅在 `Invariants & Boundaries` 或备注说明命名逻辑可复用）；明确首次写入使用原子排他机制（如 `create_new` 占位）解析 `-1`、`-2`… 后将该最终路径锁定给当前文档，后续保存直接覆写该已绑定文件。

4. **补全宿主写队列、唯一临时文件、关窗拦截与失败阻断（`Requirements -> E01-REQ-10`）**
   - **Before**:
     - 未限定串行写队列与唯一临时文件名，未区分“首次落盘前删空”与“已落盘后删空”，未说明关窗 `CloseRequested` 拦截及 flush 失败处理，未说明空白初始状态。
   - **After**:
     - 规定宿主层按单文档串行执行写入并使用每次唯一的隐藏非 `.md` 临时文件；初始未落盘空白态不显示 `已自动保存`，已落盘文件被清空后停笔 500 ms 正常写回 0 字节（首次落盘前已为空则跳过创建 0 字节文件）；旧写入进行中产生新编辑时完成后不误标 `已自动保存` 且立即调度最新 revision；关窗时拦截 `CloseRequested` 等待 flush 完成，若 flush 失败则阻断关窗并触发 `E01-REQ-11`。

5. **精简错误枚举并补全取消弹窗与切目录冲突解析（`Requirements -> E01-REQ-11`）**
   - **Before**:
     - 枚举 `(missing folder, read-only permission, ENOSPC, or file lock)`，且未定义取消路径弹窗或新目录已有同名文件时的行为。
   - **After**:
     - 精简为 `any storage I/O error`；明确取消路径弹窗时保持内存内容与红标不变，确认新有效目录后若目标未落盘或新目录存在同名文件则按 `E01-REQ-09` 解析冲突并原子写入最新内存内容。

6. **修正 `Verification` 矛盾用例、补全状态/未知字段测试并删除冗余 `Verify:` 段落（`Verification`）**
   - **Before**:
     - 第 4 行 `E01-REQ-09` 前提与预期自相矛盾（预设 `...-1.md` 存在却预期生成 `...-1.md`）；第 1 行写 `beyond 20%` 且未测未知字段保留；末尾 `Verify:` 段落与表格 100% 重复。
   - **After**:
     - 修正 `E01-REQ-09` 预期为跳过已存在的 `...-1.md` 并生成 `YYYYMMDD-HHMMSS.md`、`...-2.md`、`...-3.md`；`E01-REQ-06 / 07` 测试双侧越界（`< 0.25` 与 `> 0.75`）及未知字段保留；`E01-REQ-06 / 08 (Security)` 补充 `data:text/html` / `vbscript:`；`E01-REQ-10 / 11` 补充“已落盘清空写回”与“写失败态关窗被阻断”；删除末尾重复的 `Verify:` 摘要行。

### Set-Aside Findings

- None（本轮所有有效发现均已合并至修订建议，无跨前提推翻项）。

### Decisions

- **决策点（`splitRatio` 存储标度）**：建议采用 `0.25–0.75` 浮点数（默认 `0.5`）存入 `config.json` 的 `splitRatio` 字段，与 `ratio` 命名一致；若团队更偏好 `25–75` 整数百分比，可在应用时指定。

### Resolution

- Change 1 (`E01-REQ-06`, `E01-REQ-07`): **applied** (`0.25–0.75` float)
- Change 2 (`E01-REQ-08`): **applied**
- Change 3 (`E01-REQ-09`): **applied**
- Change 4 (`E01-REQ-10`): **applied**
- Change 5 (`E01-REQ-11`): **applied**
- Change 6 (`Verification`): **applied**

---

## Round 3

- **Push 1 (Consistency Check)**: `round-3-push-1-consistency-check.md`
- **Push 2 (Second-Order Thinking)**: `round-3-push-2-second-order-thinking.md`
- **Push 3 (Steelmanning)**: `round-3-push-3-steelmanning.md`

### Proposed Revision

1. **修复 `config.json` 权限边界冲突、链接归一化与防导航丢失、以及 `splitRatio` 写失败隔离（`frontmatter`, `E01-REQ-06`, `E01-REQ-07`, `Invariants & Boundaries`）**
   - **Before**:
     - `Invariants & Boundaries` 仅列 `INV-5`/`INV-6` 且写 `Story 1.2 may only read/update splitRatio`，与 `E01-REQ-11` 更新 `storagePath` 矛盾；`E01-REQ-07` 未显式复用 `E01-REQ-06` 串行写；`E01-REQ-06` 未规范化 URI 校验、未拦截预览区链接导致的 WebView 页面跳转、未隔离 `splitRatio` 写失败。
   - **After**:
     - 在 frontmatter 与 `Invariants & Boundaries` 补充 `INV-4`；明确 Story 1.2 自身布局持久化仅读写 `splitRatio`，而 `E01-REQ-11` 复用可取消恢复模式的 Story 1.1 弹窗更新 `storagePath`，且两者共用 Rust 宿主层同一串行 `config.json` 写通道；`E01-REQ-07` 显式复用 `E01-REQ-06` 的串行读写；`E01-REQ-06` 补充 URI 解码/去空白/小写归一化校验（覆盖链接与图片）、拦截预览区 `<a>` 阻止 WebView 原地导航丢稿（外部链接交系统打开或忽略、锚点仅容器内滚动），以及 `splitRatio` 写失败仅记日志保留内存、不触发 `E01-REQ-11` 红标。

2. **对齐 `E01-REQ-08` 单次渲染 30 ms 口径与保持右栏滚动位置（`E01-REQ-08`）**
   - **Before**:
     - 未明确 `≤ 30 ms` 是单次渲染执行时间还是含合并窗口，也未要求右栏 DOM 更新时保留滚动位置。
   - **After**:
     - 明确快速 `docChanged` 通过 `requestAnimationFrame` 合并跳过中间帧，单次执行的 `markdown-it` 解析与预览 DOM 更新耗时 ≤ 30 ms（10k 混合 GFM 基准），输入空闲后必渲染最终快照，且更新时保留右栏当前 `scrollTop`。

3. **打通 `E01-REQ-09` 与 `E01-REQ-10` 首次排他落盘协同、防抖期状态与关窗失败逃生出口（`E01-REQ-09`, `E01-REQ-10`）**
   - **Before**:
     - `E01-REQ-09` 未说明与临时文件原子写的配合及 `E01-REQ-11` 重绑定例外；`E01-REQ-10` 未明确防抖等待期清除 `已自动保存`、未明确关窗 flush 防重入与失败后的强制退出逃生通道。
   - **After**:
     - `E01-REQ-09` 明确首次写入在每文档串行锁内先写隐藏非 `.md` 临时文件并 `fsync`，再以原子不覆盖机制落位（或 `create_new` 占位并在失败时清理 0 字节文件），绑定路径用于后续覆盖（`E01-REQ-11` 恢复重绑定除外）；`E01-REQ-10` 明确未绑定路径且当前为空（含首次落盘前输入后删空）时不写 0 字节文件，进入 500 ms 防抖等待期时清除 `已自动保存` 提示，拦截 `CloseRequested` 期间防重入并在写入成功后校验最新 revision 才关窗，若关窗 flush 失败则阻塞关闭并触发 `E01-REQ-11`，同时提供明确的“放弃未保存更改并关闭”确认逃生出口。

4. **补全 `E01-REQ-11` 恢复边界：继续编辑重试、沿用原文件名判重与失败保持（`E01-REQ-11`）**
   - **Before**:
     - 未说明红标下继续编辑是否重试保存、未说明换目录沿用原文件名、未说明新目录再次写失败时的状态。
   - **After**:
     - 明确红标下继续编辑仍按 500 ms 防抖重试（成功即自动清标）；恢复弹窗采用不退出应用的可取消模式，确认新目录后沿用当前文档既有文件名（或原分配名）按 `E01-REQ-09` 解决冲突，仅当原子写入成功后清标，再次失败则保持红标与内存内容。

5. **拆分 `Verification` `E01-REQ-09` 单窗口与后端并发测试并补全安全/逃生用例（`Verification`）**
   - **Before**:
     - `E01-REQ-09` 用例把单窗口启动与后端 3 次并发首次写入混为一谈；缺少大小写/编码 URI 混淆、点击链接不跳转、以及关窗失败“放弃并关闭”逃生路径验证。
   - **After**:
     - 拆分 `E01-REQ-09` 为“Host Core 命名/首次写入接口 3 次并发测试”与“单窗口 UI 首次落盘及后续覆盖测试”；补充 `JaVaScRiPt:`/`file:`/点击链接不跳转校验、首次落盘前删空不写 0 字节校验、以及关窗写失败后“放弃更改并关闭”逃生路径校验。

### Set-Aside Findings

- None（本轮所有有效发现均已合并至修订建议）。

### Decisions

- None（关窗写失败提供“放弃未保存更改并关闭”确认出口与红标保持兼容，无冲突待决项）。

### Resolution

- Change 1 (`frontmatter`, `E01-REQ-06`, `E01-REQ-07`, `Invariants & Boundaries`): **applied**
- Change 2 (`E01-REQ-08`): **applied**
- Change 3 (`E01-REQ-09`, `E01-REQ-10`): **applied**
- Change 4 (`E01-REQ-11`): **applied**
- Change 5 (`Verification`): **applied**
