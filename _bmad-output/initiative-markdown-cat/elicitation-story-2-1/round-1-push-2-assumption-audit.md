以下为对 `story-antigravity-theme-switcher-statusbar-and-sync-scroll.md` 的 **Assumption Audit（假设审计）** 评审结果。

### 假设评估表

| 编号 | 隐含/显式假设 | 位置 | 置信度 | 影响程度 | 简评 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **A1** | `document.documentElement.dataset.theme` 与 `config.json` 中的 `theme` 字段存在前后端一致的枚举标识符 | `E02-REQ-09`, `E02-REQ-11` | **低** | **高** | Story、Epic 与 `DESIGN.md` 均只给出展示名称（`Obsidian Studio` 等），未约定实际属性值/持久化键名（如 `obsidian-studio` 还是 `Obsidian Studio`）。 |
| **A2** | 简单的 `isSyncing` 布尔锁与比例滚动即可在 Tauri WebView 中实现无反馈环的双栏同步滚动 | `E02-REQ-08`, `Verification E02-REQ-08` | **低** | **高** | WebView 中设置 `scrollTop` 触发 `scroll` 事件是异步的，若同步重置 `isSyncing` 仍会导致反向死循环；且正文 `Requirements` 未写明比例映射公式。 |
| **A3** | 在不修改 `StorageConfig` 既有字段的前提下，Host Core 可通过未声明的扩展机制（如 `epic-02.md` 提及的 `StorageConfig.extra`）持久化 `theme` | `E02-REQ-11`, `Invariants & Boundaries` | **低-中** | **高** | Story 正文未提及 `StorageConfig.extra` 或增量写入契约，开发时容易直接改动 `StorageConfig` 结构或覆盖未知字段，触碰边界约束。 |
| **A4** | 开发者会自动遵循 `EXPERIENCE.md` 的中英文分词口径与空文档表现来实现 `{words} 字 · {chars} 字符` | `E02-REQ-06`, `Verification E02-REQ-06` | **中** | **中** | Story 未定义 `字`（CJK 单字 + 连续英文/数字词）与 `字符`（含标点空格总长）的计算规则及空文档 `0 字 · 0 字符`。 |
| **A5** | 万字文档连续输入下的实时字数计算与同步主题切换均可天然满足 `<= 30 ms`（`OKR-4`） | `E02-REQ-06`, `E02-REQ-10` | **中** | **中** | 未说明字数统计是否允许防抖/节流或需同步执行，也未明确 CodeMirror 6 编辑器主题是否完全通过 `--mc-*` 变量联动而无重排开销。 |
| **A6** | 主题切换浮层的单实例共享、锚定方向、色点预览与键盘关闭交互会直接从 `DESIGN.md` / `EXPERIENCE.md` 继承 | `E02-REQ-10`, `Verification E02-REQ-10` | **中** | **中** | Story 未提及浮层锚定（顶栏 `top: 40px` / 状态栏 `bottom: 30px`）、`236px` 宽度、双色点预览及 `Esc`/点击外部关闭。 |
| **A7** | `config.json` 写入失败可直接复用 Epic 01 顶栏的「保存失败」徽章，且不会被 `.md` 自动保存队列状态覆盖 | `E02-REQ-12`, `Verification E02-REQ-12` | **中** | **中** | 未说明配置保存失败徽章与文档 `.md` 自动保存状态是否独立，若共用同一状态位，下一次 `.md` 自动保存成功会错误清除主题保存失败提示。 |
| **A8** | Epic 01 的编辑器（CodeMirror 6）、预览区、顶栏已全面使用 `DESIGN.md` 中的全部 19 个 `--mc-*` Token，无硬编码色值 | `E02-REQ-09`, `Verification E02-REQ-09` | **中** | **中** | `DESIGN.md` frontmatter 仅列 12 个色值而正文表列 19 个 Token（含 `--mc-syntax-*`、`--mc-bg-scrim` 等），Story 未核对 CM6 高亮是否已全部变量化。 |
| **A9** | 24 px 状态栏高度及右侧常驻控件标签（`同步滚动: 开/关`）在窄窗口下不会换行或裁切 | `Description`, `E02-REQ-07` | **中** | **低-中** | `Requirements` 未约束状态栏高度 `24px` 与 `: 开`/`: 关` 精确文案（仅 `Verification` 出现了 `: 开`/`: 关`）。 |
| **A10** | `同步滚动` 开关仅在当前会话生效，启动时始终重置为开启，不写入 `config.json` | `E02-REQ-07`, `E02-REQ-11` | **高** | **低** | 需求与 `EXPERIENCE.md` 一致，歧义风险低。 |

---

### 最弱三条假设的压力测试

1. **压力测试 A1（`dataset.theme` 与 `config.json` 标识符未定义）**
   - **极限场景**：前端开发者在 CSS 中使用 `[data-theme="paper-studio"]`，而在 TypeScript 传给 Rust `Host Core` 的配置写入接口中传入 `"Paper Studio"`（或反之）；或者 Rust 反序列化校验合法值时比对 kebab-case，而前端写入 Title Case。
   - **后果**：`E02-REQ-11` 的“未知值回退至 `Obsidian Studio`”会在每次重启时被静默触发，导致用户切换主题重启后永远失效，且 `E02-REQ-09` 的 CSS 变量选择器无法命中。

2. **压力测试 A2（`isSyncing` 防循环锁在异步 `scroll` 事件下的失效）**
   - **极限场景**：用户在 Tauri WebView 中使用触控板惯性滚动左栏源码，代码执行 `isSyncing = true; preview.scrollTop = nextTop; isSyncing = false;`。由于 DOM 赋值 `scrollTop` 触发 `scroll` 事件是异步派发的（下一帧/微任务），`preview` 的 `scroll` 监听器触发时 `isSyncing` 早已变回 `false`，于是反向计算并修改 `editor.scrollTop`，进而再次触发左栏 `scroll` 事件。
   - **后果**：双栏在惯性滚动时出现高频抖动、位置漂移或锁死（尤其当源码与预览因代码块、图片、表格导致高度非线性时，比例映射的微小误差会被反馈环放大）。

3. **压力测试 A3（`StorageConfig` 边界与 `theme` 持久化机制脱节）**
   - **极限场景**：开发者严格遵守 Story 1 `Invariants & Boundaries` 中“不得修改现有 `StorageConfig` 字段”，但不清楚 `epic-02.md` Notes 中提到的 `StorageConfig.extra` 方案。若后端 `StorageConfig` 结构体未配置 `#[serde(flatten)] extra` 且前端/Rust 以全量覆写方式保存配置，可能导致新增 `theme` 无法通过校验或覆盖已有字段；反之若开发者直接在 `StorageConfig` 新增字段但未加 `#[serde(default)]`，读取旧版 `~/.markdown-cat/config.json` 时会反序列化失败。
   - **后果**：破坏 Epic 01 配置兼容性（`INV-2`）或导致启动配置读取回退。

---

## Findings

1. **位置**：`Requirements / E02-REQ-09`、`E02-REQ-11` 及 `Verification` 对应行
   - **问题或缺失点**：全文仅使用展示名称（`Obsidian Studio`、`Midnight Graphite`、`Paper Studio`），未明确 `document.documentElement.dataset.theme` 与 `~/.markdown-cat/config.json` 中 `theme` 字段的规范字符串值（slug 还是展示名）。
   - **具体修改建议**：在 `E02-REQ-09` 与 `E02-REQ-11` 中显式锁定 3 个主题的规范键值映射（例如 `obsidian-studio` → `Obsidian Studio`、`midnight-graphite` → `Midnight Graphite`、`paper-studio` → `Paper Studio`，或明确直接以展示名作为键），并在 `Verification E02-REQ-09` / `E02-REQ-11` 中指定断言的具体字符串值。

2. **位置**：`Requirements / E02-REQ-08` 及 `Verification E02-REQ-08`
   - **问题或缺失点**：`E02-REQ-08` 仅要求“using an `isSyncing` guard”，未说明同步滚动的计算方式（`Verification` 中才出现“proportionally”，即 `scrollTop / (scrollHeight - clientHeight)`），也未规避 DOM 设置 `scrollTop` 后 `scroll` 事件异步触发导致同步重置 `isSyncing` 失效的竞态问题。
   - **具体修改建议**：在 `E02-REQ-08` 中补充：(1) 采用可滚动高度比例映射（`source.scrollTop / (source.scrollHeight - source.clientHeight)`）；(2) `isSyncing` 锁需跨异步 `scroll` 事件周期释放（例如在 `requestAnimationFrame` 中重置，或忽略由程序赋值触发的下一次 `scroll` 回调），并在 `Verification E02-REQ-08` 中增加连续/惯性滚动无回弹抖动的验证条件。

3. **位置**：`Requirements / E02-REQ-11` 及 `Invariants & Boundaries`
   - **问题或缺失点**：`Invariants & Boundaries` 规定不得修改 `StorageConfig` 现有字段（`version`、`storage_dir`、`split_ratio`），而 `E02-REQ-11` 要求持久化 `theme` 至 `~/.markdown-cat/config.json`，但未交代 `epic-02.md` Notes 已确定的 `StorageConfig.extra` 扩展通道及向后兼容反序列化要求，容易让 `bmad-build` 在改结构体还是写扩展字段上产生歧义。
   - **具体修改建议**：在 `E02-REQ-11` 或 `Invariants & Boundaries` 中明确 `theme` 通过 `StorageConfig.extra`（或保留既有字段不变的增量更新）写入 `~/.markdown-cat/config.json`，且读取缺失 `theme` 的旧版配置文件时不得报错。

4. **位置**：`Requirements / E02-REQ-06` 及 `Verification E02-REQ-06`
   - **问题或缺失点**：未定义 `{words}` 与 `{chars}` 的统计口径，以及空文档基线状态（`EXPERIENCE.md` 定义：`字` = 中文/CJK 单字数 + 连续英文/数字词数；`字符` = 文档总字符长度含标点与空格；空文档显示 `0 字 · 0 字符`），导致单元测试对中英混排、标点、空格和换行符的预期不唯一。
   - **具体修改建议**：在 `E02-REQ-06` 补充精确计算口径（CJK 字符按单字计、连续 ASCII 字母数字按词计、`chars` 为字符串总长度）及空文档 `0 字 · 0 字符` 要求，并在 `Verification E02-REQ-06` 给出具体混合文本用例与预期数字。

5. **位置**：`Requirements / E02-REQ-07` 及 `Description`
   - **问题或缺失点**：`Requirements` 仅写了“statusbar `同步滚动` button”，未说明按钮的具体状态文案（`Verification` 中才写 `同步滚动: 开` / `同步滚动: 关`），也未在 `Requirements` 中纳入状态栏 `24 px` 高度及右侧常驻不折叠约束（仅在 `Description` 和 `EXPERIENCE.md` 提及）。
   - **具体修改建议**：在 `E02-REQ-07` 中明确按钮初始文案为 `同步滚动: 开`、关闭态为 `同步滚动: 关`，并在 `E02-REQ-06` 或 `E02-REQ-07` 中补充状态栏保持 `24 px` 高度且控件不折叠换行。

6. **位置**：`Requirements / E02-REQ-10` 及 `Verification E02-REQ-10`
   - **问题或缺失点**：未说明顶栏 `主题` 与状态栏选择器共用同一单实例浮层、双色点预览、锚定方向（顶栏向下 `top: 40px` / 状态栏向上 `bottom: 30px`）以及关闭方式（点击外部、`Esc`、选中即关闭、键盘 `↑`/`↓`/`Enter`），这些均定义在 `DESIGN.md` 和 `EXPERIENCE.md` 中，但未在 Story 需求与验收表中体现。
   - **具体修改建议**：在 `E02-REQ-10` 补充“共用同一主题选择浮层并支持 `Esc`/点击外部关闭及键盘选择”，并在 `Verification E02-REQ-10` 增加从两个入口分别打开浮层、切换后浮层自动关闭且两处按钮显示同步更新的检查项。

7. **位置**：`Requirements / E02-REQ-12` 及 `Verification E02-REQ-12`
   - **问题或缺失点**：`E02-REQ-12` 要求在保存 `theme` 失败时显示顶栏「保存失败」徽章，但未界定该状态与 Epic 01 `.md` 文档自动保存状态的关系——若两者共用同一状态字段，后续的 `.md` 自动保存成功会立刻清除主题保存失败提示，或导致用户误以为文档未保存。
   - **具体修改建议**：在 `E02-REQ-12` 中明确配置写入失败触发的提示行为（复用顶栏「保存失败」徽章样式/入口，但不影响 `.md` 文档保存队列，且明确其清除时机，如再次成功写入配置或手动关闭/重试）。
