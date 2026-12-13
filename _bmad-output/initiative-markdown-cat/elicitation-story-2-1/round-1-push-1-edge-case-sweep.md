### Edge Case Sweep：边界输入与当前草稿表现

| 边界输入 / 极端场景 | 所属需求 | 当前草稿的处理方式 | 状态 |
| --- | --- | --- | --- |
| 空文档（`""`，0 字符）或仅含空白/换行/标点的文档 | `E02-REQ-06` | 未定义空文档与纯空白/标点的计数规则；`Verification` 仅测试 10,000 字符文档 | **失败/缺失** |
| 中英文混排、连续数字、Markdown 语法符（`#`、`**`）、CRLF（`\r\n`）或 Emoji | `E02-REQ-06` | 仅写「accurate `{words} 字 · {chars} 字符`」，未定义 `words`/`chars` 口径（未继承 `EXPERIENCE.md` 的 CJK 单字 + 连续英文/数字词定义，也未说明是否计入语法符号） | **失败/缺失** |
| 超大文档（> 10,000 字符，如 100,000 字符）或中文输入法 IME 组合输入中（`compositionupdate`） | `E02-REQ-06` | 仅要求 10,000 字符内 `<= 30 ms`，未明确超大文档/高频输入下的防抖或采样策略 | **部分覆盖（存在超时风险）** |
| 源栏不可滚动（`scrollHeight <= clientHeight`） | `E02-REQ-08` | 明确跳过同步，`Verification` 有对应条目 | **已覆盖** |
| 目标栏（opposite pane）不可滚动（`target.scrollHeight <= target.clientHeight`） | `E02-REQ-08` | 仅检查源栏是否可滚动，未检查目标栏可滚动范围是否为 0 | **失败/缺失** |
| 滚动极值与系统弹性过冲（`scrollTop = 0`、`scrollTop = max`、macOS 橡皮筋负值或超出最大值） | `E02-REQ-08` | 未定义滚动比例映射公式及 `[0, 1]` 边界钳制（clamp），可能导致负向或越界抖动 | **失败/缺失** |
| `isSyncing` 锁在异步原生 `scroll` 事件下的释放时机 | `E02-REQ-08` | 仅提及使用 `isSyncing` guard，未说明需跨帧/异步释放，同步释放仍可能触发浏览器异步 `scroll` 反馈环 | **失败/缺失** |
| 从 `同步滚动: 关` 切回 `同步滚动: 开` 的瞬间；以及切换/新建文档导致 `scrollHeight` 突变 | `E02-REQ-07`、`E02-REQ-08` | 未说明重新开启时是否立即对齐位置，也未明确 `同步滚动` 开关是否仅限当前会话（启动固定重置为开） | **失败/缺失** |
| `dataset.theme` 与 `config.json` 中 `theme` 字段值的格式（显示名 `"Paper Studio"` vs slug `"paper-studio"`） | `E02-REQ-09`、`E02-REQ-10`、`E02-REQ-11` | `E02-REQ-09` 列出显示名，`Verification` 写选择 `Paper Studio`，但未规定 `dataset.theme` 与持久化字段的精确枚举值 | **失败/缺失** |
| 主题选择浮层（Popover）边界：双入口单实例互斥、顶栏向下/状态栏向上锚定、点击外部/`Esc` 关闭、`↑`/`↓`/`Enter` 键盘导航、重复点击当前已选主题 | `E02-REQ-10` | 完全未提及主题浮层的单实例、双向锚定、关闭条件与键盘无障碍操作（`EXPERIENCE.md` 与 `DESIGN.md` 已定义但 Story 漏写） | **失败/缺失** |
| `~/.markdown-cat/config.json` 中 `theme` 缺失或为未知字符串（如 `"Neon"`） | `E02-REQ-11` | 明确回退至 `Obsidian Studio` | **已覆盖** |
| `~/.markdown-cat/config.json` 文件不存在、JSON 损坏、旧版仅含 `{version, storage_dir, split_ratio}`，或 `theme` 为非字符串类型（`null`、`123`、`""`、`{}`） | `E02-REQ-11` | 仅覆盖 `missing or unknown`，未覆盖畸形 JSON / 非字符串类型及通过 `StorageConfig.extra` 兼容旧版配置不破坏现有字段 | **失败/缺失** |
| `~/.markdown-cat/config.json` 只读或不可写时切换主题，以及随后权限恢复并再次成功保存 | `E02-REQ-12` | 覆盖了保持当前会话主题并显示 `save-failed` badge；但未定义后续写入成功时如何清除该 badge，也未要求保留原有 `StorageConfig` 字段不被破坏 | **部分覆盖** |

---

## Findings

1. **位置**：`Requirements / E02-REQ-06` 与 `Verification / E02-REQ-06` 行
   - **问题或缺失点**：草稿仅要求 `{words} 字 · {chars} 字符`“accurate”，既未定义 `words` 和 `chars` 的计算口径（`EXPERIENCE.md` 规定 `字` = 中文/CJK 单字数 + 连续英文/数字词数，`字符` = 含标点与空格的总字符长度），也未覆盖空文档（`0 字 · 0 字符`）、纯空白/纯标点文档及 IME 组合输入等边界，开发者无法确定是否剔除 Markdown 语法符或如何处理 CRLF。
   - **具体修改建议**：在 `E02-REQ-06` 中显式写出统计口径（CJK 单字数 + 连续 ASCII 字母/数字词数为 `words`，全文原始字符长度为 `chars`），并在 `Verification` 的 `E02-REQ-06` 行补充空文档（`0 字 · 0 字符`）、纯空格/标点（`0 字 · N 字符`）及中英混排用例。

2. **位置**：`Requirements / E02-REQ-07` 与 `Verification / E02-REQ-07` 行
   - **问题或缺失点**：`E02-REQ-07` 使用“persistent statusbar `同步滚动` button”表述“常驻按钮”，但未说明该开关状态是否持久化到 `config.json`；结合 `epic-02.md` 和 `EXPERIENCE.md` 均未将其纳入 `config.json` 且明确“应用启动时默认开启”，容易被误实现为持久化状态。同时未定义从 `关` 切回 `开` 时是否立即对齐两栏。
   - **具体修改建议**：在 `E02-REQ-07` 中明确 `同步滚动` 状态**仅在会话内有效、不写入 `config.json`**（每次启动固定为 `同步滚动: 开`），并规定从 `关` 切回 `开` 时保持当前滚动位置、仅在后续滚动事件发生时开始同步。

3. **位置**：`Requirements / E02-REQ-08` 与 `Verification / E02-REQ-08` 行
   - **问题或缺失点**：(a) 仅对源栏做了 `scrollHeight <= clientHeight` 保护，未检查**目标栏**不可滚动的情况；(b) 未规定比例映射公式及 macOS 等平台下 `scrollTop` 弹性过冲（负值或超过 `scrollHeight - clientHeight`）时的 `[0, 1]` clamp；(c) 仅写“using an `isSyncing` guard”，未说明浏览器原生 `scroll` 事件是异步派发的，若同步重置锁会导致双向反馈环。
   - **具体修改建议**：在 `E02-REQ-08` 中补充：(1) 源栏或目标栏任一 `scrollHeight <= clientHeight` 时跳过同步；(2) 使用 `ratio = clamp(src.scrollTop / (src.scrollHeight - src.clientHeight), 0, 1)` 计算目标 `scrollTop`；(3) `isSyncing` 锁需通过 `requestAnimationFrame`（或异步帧回调）释放，并在 `Verification` 中增加过冲边界与快速双向滚动无抖动测试。

4. **位置**：`Requirements / E02-REQ-09`、`E02-REQ-11` 与 `Verification / E02-REQ-09`、`E02-REQ-10` 行
   - **问题或缺失点**：未明确 `document.documentElement.dataset.theme` 和 `config.json` 中 `theme` 字段的精确字面值格式——究竟使用带空格的展示名（`"Obsidian Studio"` / `"Midnight Graphite"` / `"Paper Studio"`）还是 kebab-case 标识（`"obsidian-studio"` 等）。前后端与 CSS 选择器若各自约定不同格式，会导致主题切换失效且每次重启回退默认主题。
   - **具体修改建议**：在 `E02-REQ-09` 与 `E02-REQ-11` 中统一锁定精确枚举值（例如 `obsidian-studio` | `midnight-graphite` | `paper-studio`，或明确直接采用 `"Obsidian Studio"` 等字符串），并在 `Verification` 的 `E02-REQ-09`/`E02-REQ-11` 中断言具体的 `dataset.theme` 属性值与 `config.json` 键值。

5. **位置**：`Requirements / E02-REQ-10` 与 `Verification / E02-REQ-10` 行
   - **问题或缺失点**：`E02-REQ-10` 漏掉了 `EXPERIENCE.md` 和 `DESIGN.md` 中对主题选择浮层（`theme-popover`）的关键约束：顶栏向下锚定（`top: 40px`）与状态栏向上锚定（`bottom: 30px`）的单实例互斥行为、点击外部/`Esc`/选中后立即关闭、以及 `↑`/`↓`/`Enter`/`Esc` 键盘导航；重复点击当前已选主题时的行为也未说明。
   - **具体修改建议**：在 `E02-REQ-10`（或拆分为明确子句）中补充：顶栏 `主题` 与状态栏选择器共用同一单实例 `theme-popover`（分别向下/向上锚定），支持 `↑`/`↓`/`Enter`/`Esc` 与点击外部关闭，选择当前已激活主题直接关闭浮层而不触发冗余写盘；并在 `Verification / E02-REQ-10` 中增加浮层单实例与键盘关闭用例。

6. **位置**：`Requirements / E02-REQ-11`、`E02-REQ-12`、`Invariants & Boundaries` 与 `Verification / E02-REQ-11`、`E02-REQ-12` 行
   - **问题或缺失点**：(a) `epic-02.md` Notes 已明确通过 `StorageConfig.extra` 承载 `theme` 扩展，而 Story 仅在 `Invariants & Boundaries` 要求不修改 `version`、`storage_dir`、`split_ratio`，未说明 `theme` 应挂载于 `StorageConfig.extra` 及兼容旧版不含 `theme` 的 `config.json`；(b) `E02-REQ-11` 未覆盖 JSON 语法损坏或 `theme` 为非字符串类型（如 `null`、数字、空字符串 `""`）的回退；(c) `E02-REQ-12` 未说明在显示 `save-failed` badge 之后，若后续再次切换主题且写入成功，该 badge 应自动清除，也未要求写入失败时不得损坏或清空既有的 `StorageConfig` 字段。
   - **具体修改建议**：在 `E02-REQ-11` 中明确 `theme` 持久化于 `StorageConfig.extra`（兼容旧版配置、文件缺失、JSON 解析失败及非字符串/空值，均静默回退 `Obsidian Studio` 不阻塞启动）；在 `E02-REQ-12` 中补充后续写入成功时清除 `save-failed` badge；并在 `Verification / E02-REQ-11` 与 `E02-REQ-12` 中补充非字符串 `theme` 容错、原有字段完好性检查及 badge 恢复断言。
