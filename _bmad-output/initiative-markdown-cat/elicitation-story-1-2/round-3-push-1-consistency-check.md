# Round 3 — Push 1: Consistency Check

- **Target**: `_bmad-output/initiative-markdown-cat/tickets/epic-01/tickets/story-dual-pane-live-editor-auto-naming-and-atomic-auto-save.md`
- **Method**: Consistency Check (`wrong`)

### 相互冲突的陈述对（Pairs of claims that conflict）

1. **首次写入的排他创建 vs. 原子覆盖写入（`E01-REQ-09` vs. `E01-REQ-10`）**
   - **陈述 A**（`E01-REQ-09`，第 42 行）：首次写入时使用原子排他创建（atomic exclusive creation）并递增 `-1`、`-2`… 解决重名冲突。
   - **陈述 B**（`E01-REQ-10`，第 43 行）：Host Core 通过“同目录唯一隐藏非 `.md` 临时文件 + `fsync` + `rename`”串行执行每次落盘。
   - **冲突原因**：标准 `rename` 在 POSIX/Windows 上会直接覆盖已存在的目标文件，本身不具备排他性；若仅靠 `rename`，无法保证首次写入不覆盖并发或既有的同名 `.md` 文件；若先用 `create_new(true)`（`O_EXCL`）占位再 `rename`，则在极短窗口内会产生 0 字节 `.md` 文件且需在异常时清理。
   - **应保留及原因**：**两条机制均需保留，但需明确职责边界**——保留 `E01-REQ-10` 的“隐藏非 `.md` 临时文件 + `fsync` + `rename`”作为通用落盘原子性保障，同时在 `E01-REQ-09` 中补充说明首次写入如何与临时文件配合（例如：在单文档/目录命名锁下先完成临时文件写入与 `fsync`，再通过 `create_new` 占位/非覆盖链接或异常回滚清理来保证既不产生残留 0 字节文件也不覆盖已有文件）。

2. **单窗口无 `New` 边界 vs. 1 秒内触发 3 次首次写入的验收用例（`Invariants & Boundaries` / `E01-REQ-09` vs. `Verification E01-REQ-09`）**
   - **陈述 A**（第 42、48–49 行）：本 Story 受 `INV-5`（单双栏窗口）约束，启动时仅在内存中分配一个 `YYYYMMDD-HHMMSS.md` 并在首次写入后绑定路径用于后续覆盖；`New` 功能明确留给 Story 1.3（第 49 行：“naming helper remains reusable for Story 1.3 `New`”）。
   - **陈述 B**（`Verification E01-REQ-09`，第 58 行）：在 `...-1.md` 已存在时，“Launch without typing; trigger 3 concurrent/sequential first writes within 1 second”，产出 `YYYYMMDD-HHMMSS.md`、`...-2.md`、`...-3.md`。
   - **冲突原因**：在 Story 1.2 单窗口且没有 `New` 的前提下，UI 会话内只有一个文档实例，首次写入绑定路径后后续均为覆盖写入，无法通过 UI 在 1 秒内触发 3 次独立的“首次写入”。
   - **应保留及原因**：保留**陈述 A**（Story 1.2 单窗口单文档边界），修改**陈述 B**的测试条件描述——明确该用例在 **Host Core 命名/首次写入接口的后端集成测试**中以同一 `YYYYMMDD-HHMMSS.md` 基础名并发/顺序调用 3 次来验证（同时覆盖为 Story 1.3 `New` 预留的复用能力）。

3. **`config.json` 仅允许读写 `splitRatio` vs. 写失败后复用 Story 1.1 路径弹窗（`Invariants & Boundaries` vs. `E01-REQ-11`）**
   - **陈述 A**（`Invariants & Boundaries`，第 49 行）：不得更改 Story 1.1 的 `~/.markdown-cat/config.json` 路径校验与启动弹窗行为，“Story 1.2 may only read/update `splitRatio` via serialized read-modify-atomic-write while preserving all existing and unknown fields”。
   - **陈述 B**（`E01-REQ-11`，第 44 行 & `Verification E01-REQ-11`，第 60 行）：写失败后点击红色徽标打开 Story 1.1 路径弹窗，确认新文件夹后按 `E01-REQ-09` 解决冲突、重新绑定目标路径并立即原子写入。
   - **冲突原因**：Story 1.1 路径弹窗确认后会向 `config.json` 写入 `storagePath`。若 Story 1.2 复用 Story 1.1 弹窗更新目录，则会修改 `config.json` 中的 `storagePath`，与“only read/update `splitRatio`”冲突；若禁止弹窗写入 `storagePath`，又改变了 Story 1.1 弹窗的既有行为，与“Must not change ... modal behavior from story 1”冲突。
   - **应保留及原因**：保留**陈述 B**（复用 Story 1.1 路径弹窗完成目录恢复并持久化新 `storagePath`），收窄**陈述 A**的措辞——将第 49 行明确为“Story 1.2 自身新增的持久化逻辑仅读写 `splitRatio`；`E01-REQ-11` 恢复流程直接调用未改动的 Story 1.1 路径弹窗以更新 `storagePath`”。

4. **每次 `docChanged` 在 30 ms 内更新 DOM vs. 合并快速连续更新（`E01-REQ-08` & `Verification E01-REQ-08`）**
   - **陈述 A**（第 41、56 行）：`docChanged` 发生时，`markdown-it` 必须在 30 ms 内完成预览 DOM 更新（Verification 第 56 行：“Only `docChanged` triggers `markdown-it` parse + preview DOM update in ≤ 30 ms”）。
   - **陈述 B**（第 41 行）：“coalescing rapid updates so source typing never stalls and the final snapshot always renders on idle”。
   - **冲突原因**：如果对快速连续输入进行合并（coalescing，如基于 `requestAnimationFrame` 或尾随调度），中间的 `docChanged` 事件会被跳过或延迟合并，不会每次都触发 DOM 更新；反之若每次 `docChanged` 都同步在 30 ms 内更新 DOM，则不存在合并。
   - **应保留及原因**：**两者均保留但需消除度量口径歧义**——明确 `≤ 30 ms` 指的是“单次被执行的 `markdown-it` 解析 + 预览 DOM 更新耗时上限（10k 字符混合 GFM 文档）”，而在连续输入突发期间允许通过帧合并/单待渲染队列跳过中间状态，并保证输入空闲后最终快照在 30 ms 内完成渲染。

5. **首次写入绑定用于“所有后续覆盖” vs. 写失败恢复时重新绑定路径（`E01-REQ-09` vs. `E01-REQ-11`）**
   - **陈述 A**（`E01-REQ-09`，第 42 行）：首次写入解析出路径后，“bind that resolved path to the document for all subsequent overwrites”。
   - **陈述 B**（`E01-REQ-11`，第 44 行 & `Verification E01-REQ-11`，第 60 行）：写失败后选择新目录，“resolves any path collision per `E01-REQ-09`, re-binds the target path, immediately triggers an atomic write”。
   - **冲突原因**：`E01-REQ-09` 未给“all subsequent overwrites”留出异常恢复例外；且 `E01-REQ-11` 未说明在新目录按 `E01-REQ-09` 解决冲突时，是使用文档原有的 `YYYYMMDD-HHMMSS.md` 基础名还是重新生成当前时间戳（尽管 `Verification E01-REQ-11` 测试“新目录已存在 `YYYYMMDD-HHMMSS.md`”隐含了使用原基础名）。
   - **应保留及原因**：保留**陈述 B**的恢复重绑定能力，在 `E01-REQ-09` 补充“除非因 `E01-REQ-11` 写失败恢复而重新绑定”，并在 `E01-REQ-11` 中明确重绑定时沿用当前文档既有的 `YYYYMMDD-HHMMSS.md` 基础名进行冲突递增。

## Findings

1. **位置**：`Requirements -> E01-REQ-09`（第 42 行）与 `E01-REQ-10`（第 43 行）
   - **存在的问题或缺失**：未说明首次写入的“原子排他创建”与“隐藏非 `.md` 临时文件 + `fsync` + `rename`”如何协同，存在用 `rename` 意外覆盖既有同名文件或残留 0 字节占位文件的实现歧义。
   - **具体修改建议**：在 `E01-REQ-09` 或 `E01-REQ-10` 中明确首次写入流程：在每文档/命名串行锁内先写隐藏非 `.md` 临时文件并 `fsync`，再以不覆盖既有文件的方式完成目标 `.md` 绑定（若采用 `create_new(true)` 占位后再 `rename`，须规定失败时清理占位文件）。

2. **位置**：`Verification -> E01-REQ-09`（第 58 行）与 `Invariants & Boundaries`（第 48–49 行）
   - **存在的问题或缺失**：在没有 Story 1.3 `New` 且受 `INV-5` 单窗口约束的 Story 1.2 中，测试用例要求“Launch without typing; trigger 3 concurrent/sequential first writes within 1 second”，未说明这 3 次首次写入的触发入口，容易误导 QA 认为需要通过 UI 连续新建 3 个文档。
   - **具体修改建议**：将第 58 行的 Input/Condition 明确为通过 Host Core 首次写入/命名接口的集成测试（使用同一 `YYYYMMDD-HHMMSS.md` 基础名并发/顺序触发 3 次首次写入），并注明在单窗口 UI 中仅验证单文档首次落盘与后续覆盖。

3. **位置**：`Invariants & Boundaries`（第 49 行）与 `Requirements -> E01-REQ-11`（第 44 行）
   - **存在的问题或缺失**：第 49 行限定 Story 1.2 “may only read/update `splitRatio`”，与第 44 行调用 Story 1.1 路径弹窗切换并保存新 `storagePath` 的预期行为直接矛盾。
   - **具体修改建议**：将第 49 行修改为明确区分两条路径：Story 1.2 自身的布局持久化仅通过串行 read-modify-atomic-write 读写 `splitRatio`；`E01-REQ-11` 的失败恢复复用 Story 1.1 未改动的路径弹窗来校验并更新 `storagePath`。

4. **位置**：`Requirements -> E01-REQ-08`（第 41 行）与 `Verification -> E01-REQ-08`（第 56 行）
   - **存在的问题或缺失**：同时要求 `docChanged` 在 30 ms 内更新 DOM 与合并快速更新（coalescing），未区分单次渲染延迟与突发输入合并策略，导致基准测试口径不明确。
   - **具体修改建议**：在 `E01-REQ-08` 中明确：单次执行的 `markdown-it` 解析与预览 DOM 更新耗时 ≤ 30 ms（10k 字符混合 GFM 文档），快速连续 `docChanged` 时通过 `requestAnimationFrame` 或待渲染合并队列跳过中间帧，且输入停止后最终快照在 30 ms 内落屏。

5. **位置**：`Requirements -> E01-REQ-09`（第 42 行）与 `E01-REQ-11`（第 44 行）
   - **存在的问题或缺失**：`E01-REQ-09` 写明绑定路径用于“all subsequent overwrites”，未覆盖 `E01-REQ-11` 重绑定场景；`E01-REQ-11` 也未明确新目录冲突检测使用的是原文档内存中的 `YYYYMMDD-HHMMSS.md` 基础名还是新时间戳。
   - **具体修改建议**：在 `E01-REQ-09` 末尾补充“（`E01-REQ-11` 恢复重绑定除外）”，并在 `E01-REQ-11` 补充“使用文档原 `YYYYMMDD-HHMMSS.md` 基础名在新目录按 `E01-REQ-09` 解决冲突”。

6. **位置**：`Requirements -> E01-REQ-07`（第 40 行）
   - **存在的问题或缺失**：仅要求双击分隔条重置 `splitRatio` 为 `0.5` 并持久化，未明确其复用 `E01-REQ-06` 的串行 read-modify-atomic-write 机制，也未说明双击末次 `pointerup` 与双击重置写入之间的并发顺序。
   - **具体修改建议**：在 `E01-REQ-07` 中补充“via the same serialized read-modify-atomic-write to `~/.markdown-cat/config.json` as `E01-REQ-06`”，以确保双击结束时的 `pointerup` 与 `dblclick` 重置不会互相覆盖或乱序写盘。

7. **位置**：YAML frontmatter `invariants`（第 16–18 行）与 `Invariants & Boundaries`（第 48 行）
   - **存在的问题或缺失**：文档仅列出 `INV-5`、`INV-6`，遗漏了第 49 行和 `E01-REQ-06`/`E01-REQ-11` 直接依赖的 `INV-4`（`~/.markdown-cat/config.json` 固定路径与路径弹窗不变量）。
   - **具体修改建议**：在 frontmatter `invariants` 与第 48 行 `Binding invariants` 中补充 `INV-4`（注明 Story 1.2 仅消费并遵守其边界，不修改 Story 1.1 行为）。
