# Round 1 — Push 2: Assumption Audit

- **Target**: `_bmad-output/initiative-markdown-cat/tickets/epic-01/tickets/story-dual-pane-live-editor-auto-naming-and-atomic-auto-save.md`
- **Method**: Assumption Audit (`missing`)

### 假设评估表（Assumption Audit）

| ID | 假设内容（源自文档条款） | 置信度 | 影响 |
| --- | --- | --- | --- |
| A1 | `E01-REQ-09`：同一秒内重复触发命名时，仅靠 `-1` 后缀规则（未定义 `-2`、`-3` 递推与磁盘查重时机）即可避免文件名冲突 | 低 | 高 |
| A2 | `E01-REQ-09`：空白文档启动时是否立即在磁盘创建 0 字节文件、还是仅在首次编辑后落盘，开发与 QA 无需明确约定即可达成一致 | 低 | 高 |
| A3 | `E01-REQ-09`：本 Story 提及 `or New is triggered`，但 Story 1.3 才实现顶部栏 `New` 按钮；开发无需定义本 Story 的触发边界或内部命令接口 | 中 | 中 |
| A4 | `E01-REQ-07` & Verification：将分栏比例持久化到 `~/.markdown-cat/config.json` 不会与 Story 1.1 的校验逻辑冲突，且无需约定字段名、默认值与拖动防抖写入时机 | 中 | 中 |
| A5 | `E01-REQ-08` & Verification：10,000 字符文档在主线程用 `markdown-it` 渲染 ≤ 30 ms，无需区分纯文本与重度 Markdown（代码块/表格），也无需明确是否包含 DOM 挂载重绘耗时 | 低 | 高 |
| A6 | `E01-REQ-10` & Verification：本地原子写入（临时文件 + `fsync` + `rename`）耗时足够让 Topbar 稳定观测到 `保存中…` → `已自动保存` 状态，且无需在 Requirements 中定义该状态流 | 中 | 高 |
| A7 | `E01-REQ-10`：编辑停顿 500 ms 防抖期间若用户关闭窗口或退出应用，无需额外 flush 机制也不会丢失最后 500 ms 内的编辑内容 | 低 | 高 |
| A8 | `E01-REQ-11` & Verification：Requirements 仅要求“显示可点击的失败徽章并保留内存内容”，开发会自动实现“点击打开路径弹窗并在路径恢复后立即补写内存内容”的完整闭环 | 低 | 高 |

### 最弱的 3 个假设压力测试

1. **A1 / A2 压力测试：同秒碰撞递推与空白文档落盘时机（`E01-REQ-09`）**
   - **压力场景**：用户在 1 秒内连续启动两次应用（或未来 Story 1.3 快速连点 `New` 3 次），或者启动后尚未输入任何字符就关闭应用。
   - **暴露出的断裂**：
     - 草案仅写了 `with -1 collision suffix`，未定义第 3 次同秒触发是 `-2` 还是报错，存在 3 次及以上触发即覆盖或失败的风险。
     - 若启动时“只在内存中分配文件名、首次自动保存才写盘”，则 1 秒内启动的两个实例在首次写盘前检查磁盘均未发现 `YYYYMMDD-HHMMSS.md`，都会拿到同一个文件名并在 500 ms 后互相覆盖；若启动时“立即在磁盘创建 0 字节文件占坑”，则每次打开不写字也会在用户文件夹留下大量空 `.md` 文件，且与 `E01-REQ-10`“停笔 500 ms 才写盘”的行为耦合不清。

2. **A8 压力测试：写失败后的恢复闭环断层（`E01-REQ-11`）**
   - **压力场景**：用户编辑到一半时存储目录权限被收回或目录被删除，触发红色失败徽章；用户点击徽章重新选择了一个有权限的新目录。
   - **暴露出的断裂**：
     - `E01-REQ-11` 的 Requirement 正文只要求“显示可点击的失败徽章并保留内存内容”，完全没有写明“点击徽章后的动作”以及“新路径生效后如何处理当前内存中的脏数据”。
     - Verification 表格突然要求 `click opens path modal`，不仅超出 Requirement 文本范围，而且即便弹窗重选了目录，文档并未定义：当前未保存文档是否立即迁移到新目录并触发一次原子写入？成功后红色徽章是否自动清除？若新目录已存在同名时间戳文件如何处理？

3. **A5 压力测试：10,000 字符 ≤ 30 ms 的性能口径与主线程卡顿（`E01-REQ-08`）**
   - **压力场景**：在 10,000 字符且包含多段嵌套列表、复杂表格与围栏代码块的文档中，用户在左栏连续高速打字（每 80–120 ms 一次按键）。
   - **暴露出的断裂**：
     - `E01-REQ-08` 要求“update the preview pane within 30 ms”，但 Verification 的 Check Method 只写了 `EditorView.updateListener benchmark`。在 `updateListener` 里同步测量 `md.render(doc)` 字符串解析时间，与把 HTML 真正写入右栏 DOM 并完成浏览器布局/绘制（`update the preview pane`）是两个量级。
     - 未限定测试文档的内容结构（10k 纯段落 vs 10k 复杂表格），也未说明是否允许用 `requestAnimationFrame` 或短节流合并连续击键，容易导致“单次解析达标但连续打字主线程掉帧”或验收标准扯皮。

## Findings

1. **位置**：`Requirements` — `E01-REQ-09` 及 `Verification` — `E01-REQ-09` 行
   - **存在的问题或缺失**：仅写了 `with -1 collision suffix`（以及示例 `...-1.md`），未定义第 3 次及更多次同秒碰撞的递增规则；同时未明确空白文档是在“启动/新建时立即落盘占坑”还是“首次非空编辑防抖后才落盘”，导致多实例同秒启动存在覆盖竞态或产生大量 0 字节空文件。
   - **具体修改建议**：在 `E01-REQ-09` 明确碰撞后缀为递增序号 `-1`、`-2`、…`-N` 直到目标目录不存在同名文件；并明确落盘策略（例如：启动空白文档仅当发生首次非空输入并在 500 ms 防抖写盘时创建文件，写盘前由 Rust 宿主在临界区内最终确认无同名文件，若冲突则顺延 `-N` 后缀并回传最终文件名）。

2. **位置**：`Requirements` — `E01-REQ-09`（`WHEN startup completes or New is triggered`）
   - **存在的问题或缺失**：`New` 按钮与顶部栏操作已明确划归 Story 1.3，本 Story 1.2 并无 `New` UI 入口。在 Requirement 触发条件中直接写 `or New is triggered` 会让开发与 QA 对“本 Story 是否要实现 New 动作或只暴露 Rust/前端命名函数”产生歧义。
   - **具体修改建议**：将触发条件收敛为本 Story 可独立验证的边界——即“启动空白文档时由 Host Core 分配文件名”，同时补充说明“命名逻辑封装为可被后续 Story 1.3 `New` 流程复用的独立函数/Command”。

3. **位置**：`Requirements` — `E01-REQ-07`、`Invariants & Boundaries` 及 `Verification` — `E01-REQ-06 / 07` 行
   - **存在的问题或缺失**：`E01-REQ-07` 与 Verification 要求将分栏比例持久化到 `config.json`，但未声明 `config.json` 中用于存储比例的字段名、无该字段时的默认值（50%），也未说明用户拖动分隔条（`E01-REQ-06`）结束时是否同样持久化比例，以及拖动过程中是否防抖写盘（避免每像素移动触发一次 `config.json` 写盘）。另外 `Invariants & Boundaries` 只说不得改动 Story 1.1 的路径校验与启动弹窗，未明确允许向 `config.json` 追加/更新分栏比例字段。
   - **具体修改建议**：明确 `E01-REQ-06` 拖动释放（或防抖后）与 `E01-REQ-07` 双击复位均持久化分栏比例字段（如 `splitRatio`）至 `~/.markdown-cat/config.json`，默认值为 `0.5`；并在 `Invariants & Boundaries` 补充允许在不破坏 Story 1.1 已有字段校验的前提下读写该字段。

4. **位置**：`Requirements` — `E01-REQ-08` 及 `Verification` — `E01-REQ-08` 行
   - **存在的问题或缺失**：Requirement 要求“update the preview pane within 30 ms”，但 Verification 仅以 `EditorView.updateListener` 作为基准测试方法，未明确 30 ms 是仅包含 `markdown-it` 解析还是包含预览区 DOM 更新（`innerHTML`），也未界定 10,000 字符测试样本的语法构成（纯文本 vs 混合标题/列表/代码块/表格）。
   - **具体修改建议**：在 `Verification` 中明确基准测试样本为包含标准 GFM 元素（标题、列表、代码块、表格）的 10,000 字符文档，且测量终点覆盖从 `updateListener` 触发到预览容器 DOM 更新完成（含 `requestAnimationFrame` 或同步挂载），确保观测指标与“update the preview pane”一致。

5. **位置**：`Requirements` — `E01-REQ-10` 与 `Verification` — `E01-REQ-10` 行
   - **存在的问题或缺失**：
     1) Verification 中出现 `Topbar shows 保存中… → 已自动保存`，但 `Requirements`（`E01-REQ-06` 至 `E01-REQ-11`）中没有任何一条定义正常保存态的 Topbar 状态反馈文案与流转（仅 `E01-REQ-11` 提及失败徽章）。此外本地 SSD 原子写入往往在几毫秒内完成，若不定义最小展示时长或状态切换规则，QA 无法稳定观测到 `保存中…`。
     2) 未定义临时文件命名规范（如 `.tmp` 隐藏前缀）及清理策略，也未定义应用窗口关闭时若仍有未触发的 500 ms 防抖内容是否强制 flush 落盘。
   - **具体修改建议**：在 `E01-REQ-10` 补充：① 正常保存周期的 UI 状态反馈（开始写入显示 `保存中…`，写入成功转为 `已自动保存`）；② 临时文件与目标 `.md` 同目录（保证同文件系统原子 `rename`）且使用不与 `.md` 列表混淆的临时后缀；③ 窗口关闭前若有挂起的未保存变更，需同步/阻塞式完成一次原子落盘。

6. **位置**：`Requirements` — `E01-REQ-11` 与 `Verification` — `E01-REQ-11` 行
   - **存在的问题或缺失**：Requirement 正文仅写 `show a clickable failure badge preserving memory content`，未说明点击徽章的预期行为，导致 Verification 中的 `click opens path modal` 缺乏需求依据；同时未定义用户通过弹窗重新选择有效目录后，内存中的未保存内容是否立即自动写入新目录并消除失败徽章。
   - **具体修改建议**：将 `E01-REQ-11` 补全为闭环：存储不可用或只读时，保留编辑器内存内容并展示可点击的红色失败徽章；点击徽章打开路径设置弹窗（复用 Story 1.1 校验逻辑）；当新的有效目录保存后，立即将当前内存文档原子写入新目录并恢复正常保存状态。

7. **位置**：`Verification` 第 61 行（`Verify:` 总结行）
   - **存在的问题或缺失**：`Verify:` 总结行遗漏了对 `E01-REQ-09`（同秒命名冲突 `-1` 后缀）和 `E01-REQ-11`（写失败红色徽章、内存保留及点击恢复）的手工端到端验收步骤，仅覆盖了 06/07/08/10。
   - **具体修改建议**：在 `Verify:` 端到端检查清单中补全两项：验证同秒内重复触发生成 `-1` 后缀文件，以及模拟只读/移除目录权限后出现红色失败徽章、内存内容不丢失且点击可打开路径弹窗恢复。
