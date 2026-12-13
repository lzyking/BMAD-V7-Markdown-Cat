以下是针对 `story-antigravity-theme-switcher-statusbar-and-sync-scroll.md` 的 Red Team 评审结果（简体中文）：

---

## Red Team 攻击计划与逐步加固方案

### Step 1：利用共享的“保存失败”徽章制造状态互相覆盖与异步写盘乱序
- **Attack（攻击步骤）**：
  1. 在文档 `.md` 自动保存失败（顶栏已亮起 `save-failed` 徽章）的状态下，引导用户切换主题并让 `config.json` 写入成功。按 `E02-REQ-12`“clear it on a subsequent successful `theme` save”的字面实现，UI 直接清除顶栏徽章，掩盖了 `.md` 文件仍未保存成功的事实（或反之：主题写盘失败后，`.md` 自动保存成功时误清除了徽章）。
  2. 用户在 200ms 内连续点击切换主题 `graphite` -> `paper` -> `obsidian`，触发三次并发的异步写盘操作。由于磁盘 I/O 乱序完成，第 1 次写盘（`graphite`）晚于第 3 次（`obsidian`）落盘，导致内存/UI 显示 `obsidian` 而 `~/.markdown-cat/config.json` 实际持久化了 `graphite`；或者前一次失败回调在后一次成功之后到达，错误点亮保存失败徽章。
- **Hardening（加固方案）**：
  - 在 `E02-REQ-12` 中明确徽章状态隔离：顶栏 `save-failed` 徽章的显示条件应为 `docSaveFailed || themeSaveFailed`（或按来源分别维护独立布尔标志），`theme` 保存成功仅清除 `themeSaveFailed`，不得清除 `.md` 保存队列的失败状态；`.md` 保存成功同理不得清除 `themeSaveFailed`。
  - 在 `E02-REQ-11` / `E02-REQ-12` 中规定主题写盘采用**串行队列或单调递增请求版本号（last-write-wins）**：后发起的写盘请求覆盖/取消过时的失败状态回调，确保最终落盘值与当前活跃会话主题一致。

### Step 2：利用 1 帧 `rAF` 布尔锁的窗口期诱导双栏同步滚动死循环与高度变化错位
- **Attack（攻击步骤）**：
  1. 在 macOS WebView 的惯性滚动（momentum scrolling）或 CSS `scroll-behavior: smooth` 下，对目标栏设置 `target.scrollTop = ...` 后，系统可能在 `requestAnimationFrame`（约 16ms）释放 `isSyncing` **之后**才派发目标栏的 `scroll` 事件，此时锁已解开，目标栏把被动滚动当成用户主动滚动反向同步给源栏，引发双向拉扯抖动或死循环。
  2. 当目标栏恰好已在目标位置（`Math.abs(target.scrollTop - nextTop) < 1`）时，写入 `target.scrollTop` 不会触发目标栏的 `scroll` 事件，但 `isSyncing` 依然占用 1 帧窗口，吞掉用户紧接着在另一栏发起的滚动。
  3. 用户切换至空白文档（`New`）或加载新历史文档时，若未规定重置双栏滚动位置，旧文档残留的 `scrollTop` 与高度变化会触发错误的同步比例计算。
- **Hardening（加固方案）**：
  - 在 `E02-REQ-08` 中补充两项约束：① 目标栏禁止使用 `scroll-behavior: smooth` 进行程序化同步（使用瞬时赋值），并在设置 `target.scrollTop` 前检查差值（如 `< 1px` 则跳过赋值与加锁）；② 在同步锁中不仅依赖单次 `rAF` 布尔标志，而是记录**期望同步目标位置 / 抑制窗口（如双 `rAF` 或忽略与刚写入 `scrollTop` 相等的被动回调）**，防止跨帧惯性/异步 `scroll` 事件反噬。
  - 在 `E02-REQ-07` / `E02-REQ-08` 中补充：`New` 或加载历史文档后，需在渲染完成时同步重置双栏 `scrollTop = 0`（或明确恢复策略），且不触发虚假的双向回环。

### Step 3：利用未封闭的 `theme-popover` 触发器交互与锚点/焦点边界打断键盘流
- **Attack（攻击步骤）**：
  1. 当 `theme-popover` 已由顶栏 `主题` 打开时，用户再次点击顶栏 `主题` 按钮，或直接点击状态栏主题 picker。由于 `E02-REQ-10` 仅定义了 `outside-click close` 而未定义触发器自身的 toggle 与跨触发器切换行为，点击触发器会先触发全局 `outside-click` 关闭浮层，紧接着触发按钮 `click` 重新打开，造成无法关闭或闪烁。
  2. 用户按键盘打开 `theme-popover` 并按 `↑`/`↓` 导航时，未定义初始高亮项（是当前主题还是第 1 项）以及边界行为（首尾循环还是夹断），也未定义按 `Esc` 或 `Enter` 关闭后焦点归还给原触发按钮还是 CodeMirror 6 编辑器。
  3. 仅依赖 `DESIGN.md` 的静态 `top: 40px` / `bottom: 30px` 而不定义水平对齐与视口边界约束，在窗口缩窄或状态栏控件宽度变化时，`236px` 宽的浮层可能与触发按钮错位或被裁切。
- **Hardening（加固方案）**：
  - 在 `E02-REQ-10` 中明确：点击**当前已激活的触发器**应直接关闭 `theme-popover`（toggle 语义）；点击**另一个触发器**应将单实例浮层切换锚定到该触发器（或先关后开且不被 `outside-click` 误拦截）；`outside-click` 判定需显式排除两个触发器节点。
  - 明确键盘与焦点规范：打开时默认高亮当前生效主题；`↑`/`↓` 支持首尾循环（与 `EXPERIENCE.md` 一致）；关闭后将焦点还原至触发前元素（或按明确约定交还编辑器/触发按钮）。
  - 明确两处触发器的展示契约：状态栏触发器显示当前主题名称（如 `Obsidian Studio` 及色点/箭头），顶栏 `主题` 按钮是否保留固定文案 `主题`（或同步选中态）并在浮层中同步高亮。

### Step 4：利用自然语言分词与字符编码歧义击穿字数统计单测与性能预算
- **Attack（攻击步骤）**：
  1. 开发者面对 `E02-REQ-06` 的“CJK characters counted individually + contiguous ASCII alphanumeric tokens”和“total character length”时，自行做出不同假设：
     - 用 `str.length`（UTF-16 码元，一个 Emoji `🐱` 算 2 个字符）还是 `[...str].length`（Unicode 码点，算 1 个）？
     - `snake_case`、`kebab-case`、`don't`、`3.14` 算 1 个 token 还是 2 个 token？
     - CJK 是否仅含 `\u4e00-\u9fff`，是否包含日文假名/韩文/扩展汉字，以及是否排除了中文全角标点（`，。！？`）？
  2. 开发者在 CodeMirror 6 的 `docChanged` 同步回调中运行全局高开销正则并在主线程直接计入测试，只测了 `countWords()` 本身 `< 30 ms`，却导致万字文档连续输入时整体渲染（含状态栏 DOM 更新 + 预览区）超过 `OKR-4` 的 30 ms 预算。
- **Hardening（加固方案）**：
  - 在 `E02-REQ-06` 中给出精确口径：明确 `words` 的 CJK 字符范围（如仅汉字/假名/谚文，不含 CJK 标点）与 ASCII 词定义（纯 `[A-Za-z0-9]+` 不含 `_`/`-`/`'`，或明确列出允许的连接符）；明确 `chars` 是 `text.length` 还是 Unicode 码点计数。
  - 明确 `30 ms` 预算涵盖从文档变更到状态栏 DOM 文本更新完成（不阻塞 CodeMirror 6 键入帧）。

### Step 5：利用启动异步读取时序与 JSON 损坏覆盖漏洞制造首屏闪烁或配置丢失
- **Attack（攻击步骤）**：
  1. 启动时前端先以默认 `obsidian` 渲染首屏，随后异步读取 `~/.markdown-cat/config.json` 发现 `theme: "paper"` 再切换 `dataset.theme`，造成启动瞬间从黑闪到白的 FOUC 闪烁，违背无闪烁体验。
  2. 当 `config.json` 为**格式错误的 JSON（malformed JSON）**时，按 `E02-REQ-11` 回退至 `obsidian` 正常启动；但随后用户切换主题触发保存，若后端采用“读取-解析-合并写入”且解析失败直接返回错误，会导致该用户此后**永远无法保存主题**；若直接覆写文件，则会静默销毁用户原本写在里面的 `storage_dir` 等配置，违背“preserving `version`, `storage_dir`, `split_ratio`”原则。
  3. 忽略字符串规范化问题：若配置文件中出现 `"Paper"` 或 `" paper "`，未明确按 `unknown` 回退。
- **Hardening（加固方案）**：
  - 在 `E02-REQ-11` 中补充：启动阶段应在首屏可见渲染前（或同步挂载前）读取并应用 `dataset.theme`，避免首屏从默认暗色闪变到浅色。
  - 明确 `theme` 仅接受精确小写枚举值 `"obsidian" | "graphite" | "paper"`（大小写不匹配或含空白均视为 `unknown` 回退至 `"obsidian"`）。
  - 明确 `config.json` 损坏时的写盘策略（例如：保留原损坏文件备份如 `config.json.bak` 后以默认结构重建并写入新 `theme`，或在内存保留默认 `StorageConfig` 重建写入，而非永久报错阻断后续保存）。

### Step 6：利用 `DESIGN.md` 语法 Token 不足与 CodeMirror 6 主题机制脱节制造浅色模式对比度事故
- **Attack（攻击步骤）**：
  1. `E02-REQ-09` 要求“including `--mc-syntax-*` consumed by CodeMirror 6 without remounting the editor”，但 `DESIGN.md` 仅定义了 `--mc-syntax-heading` 和 `--mc-syntax-code` 两个语法变量。
  2. 开发者在 CodeMirror 6 中对普通正文、光标（caret）、选区（selection）、行号（gutter）、链接、引用、斜体/粗体继续沿用了 CodeMirror 默认主题或硬编码深色样式。切换到 `Paper Studio`（`#FFFFFF` / `#F8FAFC`）时，出现浅色背景配浅色光标/选区或不可读高亮。
- **Hardening（加固方案）**：
  - 在 `E02-REQ-09` 中补充约束：CodeMirror 6 的编辑器表面、光标、选区背景、行号/边框及所有语法高亮样式均必须通过静态 CSS 规则或一次性挂载的 `EditorView.theme` / `HighlightStyle` 引用 `--mc-*` 变量（如 `--mc-fg-primary`、`--mc-accent`、`--mc-accent-tint`、`--mc-syntax-heading`、`--mc-syntax-code` 等），严禁在扩展中硬编码颜色值，确保切换到 `Paper Studio` 时无不可读元素。

---

## Findings

1. **位置**：`Requirements` — `E02-REQ-12`；`Verification` — `E02-REQ-12` 行
   - **漏洞/矛盾点**：顶栏保存失败徽章与 `.md` 自动保存队列共用状态时未定义隔离与清除边界；同时异步写盘未规定串行化/防乱序机制。`theme` 写盘成功直接清除徽章会误清 `.md` 保存失败提示；快速连点切换主题会导致后发先至的写盘覆盖新主题或错误点亮失败徽章。
   - **具体修改建议**：在 `E02-REQ-12` 中明确主题保存失败与 `.md` 保存失败维护独立状态标志（仅在双方均无失败时清除顶栏徽章），并要求主题写盘按最新请求顺序生效（串行队列或请求版本校验）；在 `Verification` `E02-REQ-12` 行补充“并发 `.md` 保存失败时切换主题成功不误清 `.md` 失败徽章”及“快速连点最终状态一致”的负向用例。

2. **位置**：`Requirements` — `E02-REQ-08`；`Verification` — `E02-REQ-08` 行
   - **漏洞/矛盾点**：`isSyncing` 仅靠单个 `requestAnimationFrame` 异步释放，在存在 WebView 惯性滚动（跨多帧异步派发 `scroll` 事件）或 CSS 平滑滚动时仍可能触发反馈死循环；且当 `target.scrollTop` 已等于目标值时不会触发目标栏 `scroll` 事件但仍占用 1 帧锁。此外未说明 `New` 或加载历史文档时滚动位置如何重置。
   - **具体修改建议**：在 `E02-REQ-08` 中禁止同步赋值使用平滑滚动、要求目标值变化 `< 1px` 时跳过写入与加锁，并将防反馈机制强化为抑制与程序写入值相匹配的被动 `scroll` 回调（或双帧/目标值比对守卫）；明确文档切换（`New`/加载历史）时重置双栏 `scrollTop`。在 `Verification` `E02-REQ-08` 行补充跨帧延迟 `scroll` 事件不回环的测试。

3. **位置**：`Requirements` — `E02-REQ-10`；`Verification` — `E02-REQ-10` 行
   - **漏洞/矛盾点**：未定义 `theme-popover` 已打开时再次点击同一触发器或点击另一触发器的行为（`outside-click` 易与触发器点击冲突导致关了又开）；未定义 `↑`/`↓` 初始高亮项与首尾是否循环，以及关闭后焦点归属；未明确状态栏触发器的具体文案同步格式（对比 `EXPERIENCE.md` 的 `Obsidian Studio ▾`）及窄窗口下的水平锚定约束。
   - **具体修改建议**：在 `E02-REQ-10` 中明确：① `outside-click` 排除两个触发器节点，点击当前触发器关闭、点击另一触发器切换锚点；② 打开时高亮当前主题，`↑`/`↓` 循环移动，关闭后还原焦点；③ 明确状态栏触发器同步更新当前主题名称与色点，浮层水平对齐不超出视口边界。在 `Verification` `E02-REQ-10` 行补充上述交互测试。

4. **位置**：`Requirements` — `E02-REQ-06`；`Verification` — `E02-REQ-06` 行
   - **漏洞/矛盾点**：字数与字符数口径存在实现歧义：未界定 CJK 字符的 Unicode 范围（是否含全角标点、日韩假名/谚文）、未界定 ASCII 词是否包含 `_`/`-`/`'`（如 `snake_case`、`e-mail`、`don't`）、未界定 `chars` 是 UTF-16 `length` 还是 Unicode 码点计数（影响 Emoji）；且未覆盖 `New` 和加载历史后的更新验证。
   - **具体修改建议**：在 `E02-REQ-06` 中明确 CJK 仅计文字不含标点、ASCII 词严格为连续 `[A-Za-z0-9]+`、`chars` 为 `string.length`（或明确码点计数）；在 `Verification` `E02-REQ-06` 行补充含 Emoji、全角标点、`snake_case`/`kebab-case` 及 `New`/加载历史场景的断言。

5. **位置**：`Requirements` — `E02-REQ-11`、`Description`
   - **漏洞/矛盾点**：① 未说明启动加载 `config.json` 并在 `dataset.theme` 应用的时机，若首屏渲染后再异步读盘应用 `paper` 主题会产生违背“without flicker”的首屏闪烁；② 当现有 `config.json` 为 malformed JSON 时，后续用户切换主题写盘应如何处理（覆盖重建还是保留备份）未定义；③ `theme` 字符串的大小写/空白容错未明确。
   - **具体修改建议**：在 `E02-REQ-11` 中明确启动时在首屏首次绘制前完成主题解析与 `dataset.theme` 注入；明确仅接受精确小写枚举值 `"obsidian" | "graphite" | "paper"`；明确损坏 JSON 文件在后续首次成功保存主题时的安全重建/备份策略，避免永久写盘失败。

6. **位置**：`Requirements` — `E02-REQ-09`
   - **漏洞/矛盾点**：`DESIGN.md` 仅定义了 `--mc-syntax-heading` 与 `--mc-syntax-code` 两个语法变量，但 `E02-REQ-09` 未约束 CodeMirror 6 的其余编辑器元素（光标、选区、行号、链接、引用、普通高亮）不得使用硬编码颜色或独立暗色主题预设，存在切换到浅色主题 `Paper Studio` 时视觉不可读的风险。
   - **具体修改建议**：在 `E02-REQ-09` 中补充：CodeMirror 6 的编辑器表面、光标、选区及非 heading/code 语法元素必须全部映射至现有 `--mc-*` 变量（如 `--mc-fg-primary`、`--mc-fg-muted`、`--mc-accent`、`--mc-accent-tint`），禁止在 CM6 扩展中使用硬编码色值。

7. **位置**：`Requirements` — `E02-REQ-06`、`E02-REQ-07`、`E02-REQ-10`
   - **漏洞/矛盾点**：`E02-REQ-07` 要求状态栏按钮 `without wrapping`（且高度固定 `24px`），但未定义极窄窗口或超大数字字数统计时，状态栏各元素的压缩/溢出优先级，可能导致按钮被挤出视口或文字重叠。
   - **具体修改建议**：在 `E02-REQ-07`（或 `E02-REQ-06`）中明确 `24px` 状态栏在窄窗口下保持单行不换行，`同步滚动` 开关与主题触发器设为不可收缩（`flex-shrink: 0`），并在 `Verification` 中增加窄窗口布局不换行/不重叠检查。
