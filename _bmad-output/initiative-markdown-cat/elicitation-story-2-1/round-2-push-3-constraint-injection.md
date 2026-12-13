### Constraint Injection 评审报告

#### 注入的硬性限制条件（The constraint added）
1. **零隐式上下文与零竞态约束**：假设开发者（`bmad-build` / `bmad-agent-dev`）仅依据本 Story 及其直接引用的 `DESIGN.md`、`EXPERIENCE.md` 编写实现与自动化测试，且系统在最坏时序下运行——包括：启动时 `config.json` 异步加载慢于首帧、用户连续快速切换主题并伴随乱序写盘失败、`.md` 自动保存失败与 `theme` 写盘失败同时或交错发生、以及同一动画帧内双栏触发反向 `scroll` 事件。

#### 迫使规格暴露的问题（What it forces）
1. **共享状态与异步时序的归属缺失**：
   - `E02-REQ-12` 复用顶栏“保存失败”徽章，但未区分失败来源是 `.md` 文档保存还是 `theme` 配置写入，导致“后续一次 `theme` 保存成功即清除徽章”在 `.md` 仍处于失败态时会产生错误清除。
   - `E02-REQ-10` 要求无闪烁切换与持久化，但未约束连续快速切换主题时异步写盘的串行化或过期失败回调丢弃策略，也未约束冷启动读取 `config.json` 与首次设置 `document.documentElement.dataset.theme` 的顺序。
2. **契约细节与边界条件存在未闭合点**：
   - `E02-REQ-11` 仅说明通过 `StorageConfig.extra` 持久化 `theme`，未明确 `theme` 在 JSON 中是作为顶层键（`serde(flatten)`）还是嵌套键，也未明确是否保留其他未知 `extra` 键以及损坏 JSON 回退时是否禁止启动覆写。
   - `E02-REQ-10` 要求“keep both triggers synchronized”，但未明确状态栏触发器展示主题名称（如 `Obsidian Studio`）还是 ID，也未说明 `theme-popover` 打开时再次点击同/异触发器的行为及键盘打开时的初始高亮与焦点回归。
   - `Verification` 表中 `E02-REQ-06` 列出了“pure whitespace/punctuation”输入却缺少对应预期输出；`E02-REQ-08` 缺少 `rAF` 释放 `isSyncing` 锁在帧内/帧后的可观测断言。

#### 解除限制后值得保留的改进（What survives when it is lifted）
即使放宽“极端竞态与零隐式上下文”的假设，以下改进仍直接提升实现的确定性与测试可过性，值得保留到 Story 终稿中：
- 明确顶栏保存失败徽章对 `document` 与 `theme` 失败状态的独立/聚合判定规则，防止跨通道误清除。
- 明确 `StorageConfig.extra` 的顶层扁平化键名 `theme`、保留其他未知字段，以及损坏配置仅在内存回退 `obsidian`。
- 明确状态栏主题触发器的展示文本、`theme-popover` 双触发器切换/重锚定规则与键盘焦点行为。
- 补全 `Verification` 表中纯空白/全角标点字数预期与 `rAF` 帧内防回环的可测试断言。

---

## Findings

1. **位置**：`Requirements / E02-REQ-12` 与 `Verification` 行 `E02-REQ-12`
   - **问题或缺失点**：`E02-REQ-12` 规定保存 `theme` 失败时显示顶栏保存失败徽章，并在后续 `theme` 保存成功后清除（`clear it on a subsequent successful theme save`）。但该徽章与父级 `.md` 自动保存失败共用。若 `.md` 自动保存正处于失败状态，此时用户切换主题且 `theme` 写入成功，按字面实现会直接清除徽章，掩盖文档未保存的事实；反之 `.md` 自动保存成功也可能误清 `theme` 写入失败状态。
   - **具体修改建议**：在 `E02-REQ-12` 中明确保存失败徽章需区分或聚合跟踪 `document` 与 `theme` 两种失败来源（仅当 `theme` 写入恢复成功且 `.md` 无未解决保存失败时才清除徽章），并在 `Verification` 行 `E02-REQ-12` 补充“当 `.md` 处于保存失败态时，切换主题成功不得清除文档保存失败提示”的验证条件。

2. **位置**：`Requirements / E02-REQ-10`、`E02-REQ-11` 与 `E02-REQ-12`
   - **问题或缺失点**：缺少两处关键异步时序约束：(a) 冷启动时若读取 `~/.markdown-cat/config.json` 为异步操作且晚于首帧渲染，默认主题与已持久化主题（如 `paper`）之间可能出现首帧闪烁；(b) 用户连续快速切换主题（如 `obsidian` -> `graphite` -> `paper`）时，若未做写盘串行化或序号校验，前一次失败的异步回调晚于后一次成功回调返回，会误显示保存失败徽章。
   - **具体修改建议**：在 `E02-REQ-11` 补充启动阶段需在工作区首帧呈现前解析并应用初始 `dataset.theme`（失败/缺失则非阻塞回退 `obsidian`）；在 `E02-REQ-12` 补充连续切换主题时的写盘串行化或 last-write-wins 校验，忽略过期请求的失败状态更新。

3. **位置**：`Requirements / E02-REQ-11` 与 `Verification` 行 `E02-REQ-11`
   - **问题或缺失点**：`E02-REQ-11` 要求通过 `StorageConfig.extra` 持久化 `theme` 并保留 `version`、`storage_dir`、`split_ratio`，但未明确 `theme` 在 `~/.markdown-cat/config.json` 中是 `serde(flatten)` 展开的顶层键还是嵌套在 `"extra"` 对象下；同时未说明配置文件中若存在其他未知 `extra` 键是否一并保留，以及遇到损坏 JSON 回退 `obsidian` 时是否禁止在启动时自动覆写原文件。
   - **具体修改建议**：在 `E02-REQ-11` 明确 `theme` 作为 `~/.markdown-cat/config.json` 的顶层字符串字段通过 `StorageConfig.extra` 读写，更新 `theme` 时保留原有核心字段及其他 `extra` 键；并明确启动回退为仅内存态回退，不重写损坏的配置文件。

4. **位置**：`Requirements / E02-REQ-10` 与 `Verification` 行 `E02-REQ-10`
   - **问题或缺失点**：`E02-REQ-10` 仅写“keep both triggers synchronized”，未明确状态栏触发器显示的是主题名称（如 `EXPERIENCE.md` 中的 `Obsidian Studio`）还是主题 ID；同时未定义单实例 `theme-popover` 在已打开状态下再次点击原触发器（关闭）或点击另一触发器（重锚定切换还是先关闭）的行为，以及键盘操作时初始高亮项（当前激活主题）和 `Esc`/选择关闭后的焦点归属。
   - **具体修改建议**：在 `E02-REQ-10` 中明确状态栏触发器展示当前激活主题的显示名称（`Obsidian Studio` / `Midnight Graphite` / `Paper Studio`），明确同触发器二次点击关闭、异触发器点击关闭并重锚定至新触发器，以及打开时默认高亮当前主题、关闭后将焦点返回原触发器（或按 `DESIGN.md` `theme-popover` 的 `236px` 与 `top: 40px` / `bottom: 30px` 锚定），并在 `Verification` 行 `E02-REQ-10` 补充对应断言。

5. **位置**：`Requirements / E02-REQ-06` 与 `Verification` 行 `E02-REQ-06`
   - **问题或缺失点**：`Verification` 行 `E02-REQ-06` 的输入列包含了 `pure whitespace/punctuation`，但期望输出列只写了空文档（`0 字 · 0 字符`）与混合文本（`"你好 world 123!"`），缺失纯空白/标点（含全角中文标点如 `，。！？`）的预期输出；此外 `E02-REQ-06` 未界定 CJK 汉字与全角标点的区分，容易在实现正则时误把中文标点计入 `words`。
   - **具体修改建议**：在 `E02-REQ-06` 明确 `words` 仅统计 CJK 表意文字单字（不含全角标点）与连续 ASCII 字母数字词，`chars` 为字符串总长度；在 `Verification` 行 `E02-REQ-06` 补充“纯空白与中英文标点输入显示 `0 字 · {chars} 字符`”的预期输出。

6. **位置**：`Requirements / E02-REQ-08` 与 `Verification` 行 `E02-REQ-08`
   - **问题或缺失点**：`E02-REQ-08` 指定使用 `requestAnimationFrame` 异步释放 `isSyncing` 锁，但 `Verification` 行 `E02-REQ-08` 仅笼统描述为“`rAF`-released guard prevents feedback loops”，未说明在 DOM 单元测试中如何区分“帧内被锁拦截”与“帧后恢复同步”。
   - **具体修改建议**：在 `Verification` 行 `E02-REQ-08` 补充可观测断言：源栏滚动触发目标栏 `scrollTop` 更新后，在 `rAF` 回调执行前对目标栏派发反向 `scroll` 事件不得修改源栏 `scrollTop`；待 `rAF` 回调执行释放 `isSyncing` 后，目标栏滚动可正常反向同步源栏。
