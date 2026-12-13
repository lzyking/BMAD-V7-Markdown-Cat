### 逆向分析（Inversion Analysis）：如何确保本 Story 彻底失败及草稿规避措施

以下配方列出了最能保证开发/规划者（`bmad-build` / `bmad-agent-dev`）在实现 Story 1 时出现歧义、返工或破坏 Epic 01 不变量的步骤，以及当前 Story 草稿必须采取的规避措施：

1. **配方第一步：把主题键名、浮层交互与状态栏布局留给开发者自由发挥**
   - **如何导致失败**：在 `E02-REQ-09` 中只写明通过 `document.documentElement.dataset.theme` 提供 `Obsidian Studio`、`Midnight Graphite`、`Paper Studio`，却不定义 `dataset.theme` 的精确字符串值（带空格的原名还是 `kebab-case`）；在 `E02-REQ-10` 中只写“从顶栏 `主题` 或状态栏选择器切换”，却删掉 `EXPERIENCE.md` 与 `DESIGN.md` 中的单实例 Popover 契约（向上/向下锚定方向、236px 宽度、双色点、键盘 `↑/↓/Enter/Esc`、点击外部关闭）以及底部 `24px` 状态栏的固定布局与 `BlankNew` 初始态。开发者必然写出前后端键名不匹配的代码，或做出两个互不同步的原生 `<select>`。
   - **草稿必须做的规避**：在 `E02-REQ-09`、`E02-REQ-10` 及其 `Verification` 中显式锁定 `dataset.theme` 枚举值、24px 状态栏的固定结构与初始态、以及双入口共用单实例主题浮层的定位与键盘/关闭规则。

2. **配方第二步：隐藏 `StorageConfig` 的扩展机制，诱使开发者直接修改后端核心结构体**
   - **如何导致失败**：`Invariants & Boundaries` 规定不得修改 `StorageConfig` 的现有字段（`version`、`storage_dir`、`split_ratio`），`E02-REQ-11` 又要求将 `theme` 持久化到 `~/.markdown-cat/config.json`，但草稿完全没有提及 `epic-02.md` Notes 中已确定的 `StorageConfig.extra` 承载方案，也没有覆盖 `config.json` JSON 损坏时的启动容错。开发者要么直接改动 `StorageConfig` 破坏序列化兼容性，要么另起炉灶新建配置文件，直接违背边界约束。
   - **草稿必须做的规避**：在 `E02-REQ-11` 与 `Invariants & Boundaries` 中明确通过 `StorageConfig.extra`（而非新增或修改顶层固定字段）读写 `theme`，并补齐配置文件损坏/不可读时的非阻塞回退要求。

3. **配方第三步：用模糊的“准确字数”和“防循环锁”掩盖实现陷阱**
   - **如何导致失败**：`E02-REQ-06` 只要求在 `<= 30 ms` 内显示“准确的 `{words} 字 · {chars} 字符`”，却不写明“中文/CJK 单字数 + 连续英文/数字词数”与“含标点空格的总字符数”的口径，导致测试无从校验“准确”；`E02-REQ-08` 把实现细节 `isSyncing` 写进需求，却不说明异步 `scroll` 事件触发时 `isSyncing` 何时重置、也不约束目标栏不可滚动（`target.scrollHeight <= target.clientHeight`）或开关重新开启时的行为，极易在双栏同步滚动中出现锁死或抖动死循环。
   - **草稿必须做的规避**：在 `E02-REQ-06` 补全 `EXPERIENCE.md` 定义的字数/字符数统计口径及空文档 `0 字 · 0 字符`；在 `E02-REQ-08` 明确比例同步约束、双侧可滚动边界以及防循环锁在异步滚动周期内的释放语义。

4. **配方第四步：要求“复用失败徽章”，却不交代如何与禁改的自动保存队列解耦**
   - **如何导致失败**：`E02-REQ-12` 要求配置写入失败时显示顶栏“save-failed badge”，而 `Invariants & Boundaries` 同时禁止修改防抖 `.md` 自动保存队列。草稿没有说明该提示是复用顶栏现有的「保存失败」状态位，也没有界定它与 `.md` 自动保存状态之间的独立触发/恢复关系，开发者要么不敢动顶栏状态组件，要么顺手改了 `.md` 自动保存队列。
   - **草稿必须做的规避**：在 `E02-REQ-12` 明确复用顶栏既有的「保存失败」提示文案/状态槽位，且仅针对主题配置写入失败路径触发，不触碰 `.md` 自动保存队列。

5. **配方第五步：不声明 CodeMirror 6 语法令牌联动与 Story 2 边界**
   - **如何导致失败**：`DESIGN.md` 包含 `--mc-syntax-heading`、`--mc-syntax-code` 等编辑器语法变量，也包含属于 Story 2 的 `slash-popover` 变量。草稿若不明确 CodeMirror 6 必须消费 `--mc-*` 变量且不重挂载编辑器实例，同时不声明 `/` 快捷面板属于 Story 2 范围外，开发者极易遗漏编辑器内语法高亮的实时换肤，或把 `slash-popover` 一并提前实现。
   - **草稿必须做的规避**：在 `E02-REQ-09` 明确 CodeMirror 6 主题/语法高亮与 `--mc-*` 的绑定要求，并在 `Invariants & Boundaries` 中显式排除 Story 2 的 `/` 快捷语法面板。

---

## Findings

1. **位置**：`Requirements / E02-REQ-06` 与 `Verification / E02-REQ-06`
   - **问题或缺失点**：需求与验收表只要求 `{words} 字 · {chars} 字符`“准确”且耗时 `<= 30 ms`，未定义 `{words}` 与 `{chars}` 的计算口径（`EXPERIENCE.md` 规定 `字` = 中文/CJK 单字数 + 连续英文/数字词数，`字符` = 含标点与空格的文档总字符长度），也未覆盖 `BlankNew` 空文档显示 `0 字 · 0 字符` 的基线状态。
   - **具体修改建议**：在 `E02-REQ-06` 中补充“按 CJK 单字数 + 连续英文/数字词数统计 `{words}`，按含标点与空格的总字符数统计 `{chars}`，空文档显示 `0 字 · 0 字符`”；在 `Verification` 对应行增加具体输入样例（如混合中英文与标点、空文档）的预期输出值。

2. **位置**：`Requirements / E02-REQ-08` 与 `Verification / E02-REQ-08`
   - **问题或缺失点**：`E02-REQ-08` 仅检查“源栏可滚动（source pane is scrollable）”，未覆盖**目标栏不可滚动**（`target.scrollHeight <= target.clientHeight`）时跳过或归零防护；同时，仅写“using an `isSyncing` guard”未说明由于 DOM `scroll` 事件异步派发，必须在滚动帧完成后释放锁，否则会导致反向循环或卡顿；此外未说明从 `同步滚动: 关` 切回 `开` 时是否保持当前位置（不强跳）。
   - **具体修改建议**：将 `E02-REQ-08` 改为聚焦可观测行为与边界：当任一栏（`scrollHeight > clientHeight` 且对侧栏同样可滚动）发生滚动时，按滚动比例同步对侧栏位置并防止异步 `scroll` 事件触发双向反馈循环；在 `Verification` 中增加“仅单侧超出视口时对侧不报错、不强跳”以及“快速连续双向滚动无死循环”的验证用例。

3. **位置**：`Requirements / E02-REQ-09`、`E02-REQ-10` 与 `Verification / E02-REQ-09`、`E02-REQ-10`
   - **问题或缺失点**：
     1. 未定义 `document.documentElement.dataset.theme` 的合法枚举键名（是带空格的 `"Obsidian Studio"` 还是 `"obsidian-studio"`），可能导致 CSS 选择器与 `config.json` 持久化值不一致。
     2. 未纳入 `DESIGN.md` 与 `EXPERIENCE.md` 已约定的主题切换浮层（Theme Picker Popover）交互契约：双入口共用单实例浮层、顶栏向下锚定（`top: 40px`）与状态栏向上锚定（`bottom: 30px`）、`236px` 宽度与双色点预览、键盘 `↑/↓/Enter/Esc` 及点击外部关闭。
     3. 未明确 CodeMirror 6 编辑器语法高亮（`--mc-syntax-heading`、`--mc-syntax-code`）必须响应 `--mc-*` CSS 变量切换，而非使用静态硬编码主题。
   - **具体修改建议**：在 `E02-REQ-09` 明确 `dataset.theme` 的确切键值映射及 CodeMirror 6 消费 `--mc-*` 变量（含 `--mc-syntax-*`）；在 `E02-REQ-10` 与对应 `Verification` 中补充单实例主题浮层的上下锚定方向、键盘导航与 `Esc`/外部点击关闭验证，并补充 `24px` 状态栏固定高度与右侧控件排列要求。

4. **位置**：`Requirements / E02-REQ-11` 与 `Invariants & Boundaries`（第 52 行）
   - **问题或缺失点**：`Invariants & Boundaries` 禁止修改 `StorageConfig` 的现有字段（`version`、`storage_dir`、`split_ratio`），但 `E02-REQ-11` 未引用 `epic-02.md`（Notes）中已确定的 `StorageConfig.extra` 扩展方案，导致规划者不清楚 `theme` 应写入 `StorageConfig.extra` 还是新增顶层字段；此外 `E02-REQ-11` 只覆盖了 `theme` 缺失或未知，未覆盖 `~/.markdown-cat/config.json` 本身 JSON 损坏时“非阻塞回退至 `Obsidian Studio`（`INV-5`）”。
   - **具体修改建议**：在 `E02-REQ-11` 中明确通过 `StorageConfig.extra` 读写 `theme`（保持 `version`、`storage_dir`、`split_ratio` 不变），并补充“当配置文件缺失、JSON 损坏或 `theme` 未知时均非阻塞回退至 `Obsidian Studio`”；在 `Verification / E02-REQ-11` 中增加损坏 JSON 场景测试。

5. **位置**：`Requirements / E02-REQ-12` 与 `Verification / E02-REQ-12`
   - **问题或缺失点**：`E02-REQ-12` 要求显示“save-failed badge”，但未明确这是复用 `EXPERIENCE.md` 所述的顶栏既有「保存失败」提示，也未说明如何在不修改 `.md` 防抖自动保存队列的前提下独立触发该提示。
   - **具体修改建议**：在 `E02-REQ-12` 中明确“复用顶栏既有的「保存失败」提示状态，仅由主题配置写入失败触发，不修改 `.md` 自动保存队列”，并在 `Verification / E02-REQ-12` 中明确验证切换主题后当前会话保持新主题且顶栏显示「保存失败」。

6. **位置**：`Invariants & Boundaries`（第 51–52 行）
   - **问题或缺失点**：由于 `References` 引用了同时包含 `slash-popover` 和 `theme-popover` 的 `DESIGN.md` 与 `EXPERIENCE.md`，`Invariants & Boundaries` 未显式声明 `/` 快捷语法命令面板（`E02-REQ-01..05`）不在本 Story 范围内（由 Story 2 覆盖），存在范围蔓延风险。
   - **具体修改建议**：在 `Invariants & Boundaries` 的 `Out of scope` / `Must not change` 中显式注明：`/` 快捷语法命令面板（`slash-popover` 与 `E02-REQ-01..05`）属于 Story 2，不在本 Story 实现范围内。
