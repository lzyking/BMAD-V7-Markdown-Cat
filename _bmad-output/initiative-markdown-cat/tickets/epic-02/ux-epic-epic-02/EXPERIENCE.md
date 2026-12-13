---
name: "Markdown Cat — Epic 02 Experience Contract"
status: final
created: "2026-12-13"
updated: "2026-12-13"
sources:
  - ../../../ux-system-markdown-cat/DESIGN.md
  - ../../../ux-system-markdown-cat/EXPERIENCE.md
  - ../../epic-02.md
  - ./DESIGN.md
---

# Markdown Cat — Epic 02 Experience Contract (`EXPERIENCE.md`)

> Spines win on conflict: 本契约严格继承父级 [DESIGN.md](../../../ux-system-markdown-cat/DESIGN.md) 与 [EXPERIENCE.md](../../../ux-system-markdown-cat/EXPERIENCE.md)，若与全局架构约束（[INV-1..5](../../epic-02.md)）或性能目标（[OKR-4](../../epic-02.md)）冲突，以父级 Spine 为准。

## Table of Contents
- [Information Architecture](#information-architecture)
- [Component Patterns](#component-patterns)
- [State Patterns](#state-patterns)
- [Tone of Voice](#tone-of-voice)
- [Interaction Primitives](#interaction-primitives)
- [Accessibility Floor](#accessibility-floor)
- [Key Flows](#key-flows)

## Information Architecture
Epic 02（`CAP-6`）在不破坏「单一纯净工作界面（[INV-5](../../epic-02.md)）」的前提下，在现有主工作区上扩展 2 个非模态轻浮层与 3 处状态栏/顶栏控件；交互原型见 [epic-02-prototype.html](./mockups/epic-02-prototype.html)。

| 界面/控件 | 触发入口 | 核心职责 | 堆叠与关闭规则 | 覆盖需求 |
| :--- | :--- | :--- | :--- | :--- |
| **`/` 快捷语法浮层** | 编辑区行首或空格后输入 `/` | 光标处跟随弹出，过滤并插入 13 项常用 Markdown 语法 | 非模态跟随光标；`Esc`、点击底部「关闭菜单」、退格删掉 `/` 或输入无匹配字符后继续键入时收起 | `CAP-6`, `UJ-4` |
| **顶栏「主题」按钮** | 顶栏右侧操作区 | 快速切换 Antigravity `ThemePreset` | 点击向下弹出主题选择浮层，与状态栏主题选择共用同一单实例浮层 | `CAP-6`, `UJ-4` |
| **状态栏扩展区** | 底部 `24px` 超薄状态栏右侧 | 常驻显示 `字数 · 字符数`、常驻 `同步滚动: 开/关` 开关（默认开）与 `ThemePreset` 切换器 | 固定底部不折叠；点击主题名称向上弹出主题选择浮层 | `CAP-6`, `OKR-4` |
| **ThemePreset 选择浮层** | 点击顶栏「主题」或状态栏主题名 | 展示 3 套预设主题色点预览并即时切换全局 `--mc-*` 变量 | 点击外部区域、`Esc` 或选中任一主题后立即关闭，并将选择写入 `~/.markdown-cat/config.json` | `CAP-6`, `INV-3` |

## Component Patterns

### `/` 快捷语法浮层（`SlashCommand`）
- **触发判定**：WHEN the writer types `/` at line start or immediately after whitespace in the source editor, the editor shall open the slash popover anchored below the active caret. Typing `/` inside URLs (`https://`) or paths (`a/b`) shall not open the popover.
- **词表结构（13 项纯 Markdown 语法）**：面板列表最大高度 `280px` 支持内部滚动，底部固定 `关闭菜单 esc` 提示栏（参考原型 [epic-02-prototype.html](./mockups/epic-02-prototype.html)）：

| 分组/顺序 | 中文名称 | 匹配关键词 | 快捷键提示 | 插入内容与光标定位 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | 标题 1 | `h1`, `title`, `标题` | `#` | `# `（光标置于末尾） |
| 2 | 标题 2 | `h2`, `subtitle`, `标题` | `##` | `## `（光标置于末尾） |
| 3 | 标题 3 | `h3`, `标题` | `###` | `### `（光标置于末尾） |
| 4 | 标题 4 | `h4`, `标题` | `####` | `#### `（光标置于末尾） |
| 5 | 项目符号列表 | `ul`, `bullet`, `list`, `列表` | `-` | `- `（光标置于末尾） |
| 6 | 有序列表 | `ol`, `ordered`, `number`, `列表` | `1.` | `1. `（光标置于末尾） |
| 7 | 待办事项 | `todo`, `task`, `check`, `待办` | `[]` | `- [ ] `（光标置于末尾） |
| 8 | 标注 | `callout`, `note`, `tip`, `标注` | `[!NOTE]` | `> [!NOTE]\n> `（光标置于第二行末尾） |
| 9 | 引用 | `quote`, `blockquote`, `引用` | `"` | `> `（光标置于末尾） |
| 10 | 表格 | `table`, `grid`, `表格` | `\| \|` | 2 列 Markdown 表格模板（光标置于首格） |
| 11 | 分隔线 | `hr`, `divider`, `line`, `分隔` | `---` | `---\n`（光标置于下一行） |
| 12 | 代码块 | `code`, `fence`, `代码` | `` ``` `` | ```` ```\n\n``` ````（光标置于中间空行） |
| 13 | 链接 | `link`, `url`, `链接` | `[]()` | `[链接文字](https://)`（选中占位文字或置于 URL 处） |

### 实时字数统计
- **计数口径**：状态栏右侧常驻显示 `{words} 字 · {chars} 字符`，其中 `字` 按「中文/CJK 单字数 + 连续英文/数字词数」计算，`字符` 为文档总字符长度（含标点与空格）。
- **性能边界**：WHILE the writer types continuously in a 10,000-character document, the word counter shall update within the existing `≤ 30 ms` render budget (`OKR-4`) without blocking CodeMirror 6 input.

### 双栏同步滚动
- **默认状态与常驻开关**：应用启动时默认开启同步滚动，底部状态栏常驻 `同步滚动: 开` / `同步滚动: 关` 切换按钮。
- **防循环锁**：WHEN the user scrolls either the editor pane or the preview pane while sync scroll is enabled, the workspace shall update the opposite pane's scroll position using an `isSyncing` guard so neither pane triggers a feedback loop.

### Antigravity 多套 Theme 切换（`ThemePreset`）
- **预设清单**：提供 `Obsidian Studio`（默认）、`Midnight Graphite`、`Paper Studio` 3 套本地静态主题（色板见 [DESIGN.md](./DESIGN.md)）。
- **切换与持久化**：WHEN the user selects a `ThemePreset` from either the topbar button or the statusbar button, the workspace shall update `document.documentElement.dataset.theme` synchronously without page reload and persist `theme` to `~/.markdown-cat/config.json`.

## State Patterns

| 场景 | 触发条件 | 界面表现与恢复动作 |
| :--- | :--- | :--- |
| **Slash 面板空匹配** | 用户输入 `/` 后继续键入关键词且 13 项均不匹配 | 面板内显示 `无匹配语法，继续输入将关闭`；再多输入 1 个无匹配字符或按 `Esc` 后自动关闭，保留用户已输入的原始文本 |
| **Slash 面板视口边界** | 光标位于编辑器下方（距底部 `24px` 状态栏不足以容纳面板）或最右侧时输入 `/` | 当光标下方空间不足以完整显示浮层（含 `关闭菜单 esc` 底栏）时，浮层自动**向上翻转至光标上方**弹出；水平方向超出右边界时向左偏移，确保面板完整可见、不被状态栏或视口底边截断 |
| **空文档字数与滚动** | 新建空白文档（`BlankNew`） | 状态栏显示 `0 字 · 0 字符`；双栏均无滚动条时同步滚动保持静默不报错 |
| **单栏不可滚动** | 左侧源码较短无滚动条而右侧预览超出视口（或反之） | 当源栏 `scrollHeight <= clientHeight` 时跳过同步计算，避免除以零或强制跳回顶部 |
| **主题加载 / 配置损坏** | 启动读取 `~/.markdown-cat/config.json` 时 `theme` 字段缺失或为未知值 | 回退至默认 `Obsidian Studio` 并正常渲染主界面，不阻塞启动（[INV-5](../../epic-02.md)） |
| **离线与权限受限** | 无网络环境（[INV-3](../../epic-02.md)）或 `~/.markdown-cat/config.json` 写入失败 | 主题切换在当前会话立即生效；若配置写入失败，顶栏沿用父级「保存失败」提示，内存主题不回滚 |

**Keyframe Storyboard — `/` 快捷语法插入与同步预览**：
- `K0 Default`：编辑区聚焦，光标位于新行或空格后，无浮层遮挡。
- `K1 Triggered & Filtered`：输入 `/to` 后，光标下方出现 `slash-popover`，列表实时过滤为「待办事项」并高亮第 1 项。
- `K2 Inserted & Synced`：按 `Enter` 后，`/to` 被替换为 `- [ ] `，浮层立即收起，右栏在 `≤ 30 ms` 内渲染出带复选框的待办项，状态栏字数同步刷新。

## Tone of Voice
- **操作按钮**：沿用 2–4 字短语（顶栏 `主题`、状态栏 `同步滚动: 开` / `同步滚动: 关`），不加感叹号。
- **面板微文案**：底部提示保持极简按键引导（`关闭菜单` + 右对齐 `esc`），空匹配提示直白客观（`无匹配语法，继续输入将关闭`）。

## Interaction Primitives
- **Slash 面板键盘导航**：
  - `↑` / `↓`：循环移动高亮项（支持在滚动容器内自动滚动到可见区）。
  - `Enter`：插入当前高亮项并关闭面板。
  - `Esc` 或 `Backspace`（删掉 `/` 时）：关闭面板并恢复正常编辑。
- **Theme 切换双入口一致性**：顶栏「主题」按钮与状态栏主题名称按钮均操作同一全局主题状态，切换后两处 UI 文案与色点同步更新。

## Accessibility Floor
- 继承父级 [Accessibility Floor](../../../ux-system-markdown-cat/EXPERIENCE.md#accessibility-floor)，不引入额外正式 WCAG/ARIA 认证流程。
- `Paper Studio` 浅色主题与两套深色主题均保持高对比度正文阅读体验（`#0F172A` on `#FFFFFF` / `#E6EDF3` on `#0D1017` / `#ECECF1` on `#141416`）。
- `/` 面板与主题切换均支持完整键盘操作（`↑`、`↓`、`Enter`、`Esc`）。

## Key Flows

### Flow-E2-1: 初学者通过 `/` 面板快速排版（对应 PRD `UJ-4` / `CAP-6`）
1. **主角（初学者写作者）** 在左栏空白文档首行输入 `/`。
2. 编辑区光标下方立即弹出 13 项 Markdown 快捷语法浮层，默认高亮第 1 项「标题 1」。
3. **高潮节拍**：作者输入 `todo` 或按方向键选中「待办事项」并按 `Enter`，编辑器自动插入 `- [ ] ` 并将光标置于待办文字位置；右栏在 `≤ 30 ms` 内渲染出复选框，底部状态栏实时更新 `字数 · 字符数`。
4. **恢复/取消路径**：若作者误触 `/` 或无匹配项，按 `Esc`、点击底部「关闭菜单」或继续输入不匹配字符，浮层自动收起且保留已输入字符。

### Flow-E2-2: 顶栏/状态栏无闪烁切换 Antigravity Theme（对应 `CAP-6` / `OKR-4` / `INV-3`）
1. **主角（高频写作者）** 在夜间或强光环境下点击顶栏「主题」按钮或状态栏右侧当前主题名称（如 `Obsidian Studio ▾`）。
2. 主题选择浮层弹出，展示 `Obsidian Studio`、`Midnight Graphite`、`Paper Studio` 3 个选项及双色点预览。
3. **高潮节拍**：作者点击 `Paper Studio`，全局 `--mc-*` CSS 变量同步替换，双栏编辑区、预览区、顶栏与状态栏瞬时切换为浅色工作台，无白屏闪烁或排版跳动，且选择即时持久化至 `~/.markdown-cat/config.json`。
4. **失败路径**：若配置文件暂不可写，当前会话仍保持所选主题可用，不打断写作。

### Flow-E2-3: 长文档双栏同步滚动与按需关闭（对应 `CAP-6`）
1. **主角（写作者）** 正在撰写超过一屏的 Markdown 长文档，状态栏默认显示 `同步滚动: 开`。
2. **高潮节拍**：作者在左栏向下滚动源码，右栏预览同步平滑跟随至对应阅读位置；反之滚动右栏预览时，左栏源码同步定位。
3. **按需关闭**：当作者希望独立固定预览区参考上文时，点击状态栏 `同步滚动: 开` 切换为 `同步滚动: 关`，两栏恢复独立滚动。
