# Round 1 — Push 3: Red Team

- **Target**: `_bmad-output/initiative-markdown-cat/tickets/epic-01/tickets/story-dual-pane-live-editor-auto-naming-and-atomic-auto-save.md`
- **Method**: Red Team (`other-side`)

### Step 1：攻击渲染信任边界——通过 `markdown-it` 预览区实现 WebView XSS 与 Tauri IPC 越权
- **攻击步骤**：
  1. 攻击者诱导用户在左栏 CodeMirror 6 中粘贴或打开含有恶意 HTML/脚本的 Markdown 文本（例如 `<img src=x onerror="window.__TAURI_INTERNALS__.invoke(...)">` 或 `[点击](javascript:...)`）。
  2. `E01-REQ-06` 与 `E01-REQ-08` 仅要求“右栏使用 `markdown-it` 实时渲染且 ≤ 30 ms”，未限制 `markdown-it` 的 `html` 选项、危险 URL 协议（`javascript:` / `data:`）或 DOM 清洗策略。
  3. 恶意载荷在 Tauri v2 特权 WebView 主线程中执行，直接调用 Rust 宿主暴露的 IPC 命令读写 `~/.markdown-cat/config.json` 或存储目录中的其他 `.md` 文件。
- **对应加固**：
  - 在 `E01-REQ-06`（或 `Invariants & Boundaries`）明确规定 `markdown-it` 必须禁用原始 HTML 解析（`html: false`）或经严格白名单清洗后挂载，并拦截 `javascript:`、`vbscript:` 等危险链接协议。
  - 在 `Verification` 中增加一条负向安全用例：输入包含 `<script>`、`onerror` 事件与 `javascript:` 链接的 Markdown，验证右栏将其作为纯文本转义或剥离，不触发脚本执行。

### Step 2：攻击自动命名与原子写入——利用并发冲突、跨分区临时文件与未持久化目录项破坏数据完整性
- **攻击步骤**：
  1. **同秒多开/连续新建覆盖**：`E01-REQ-09` 仅规定冲突后缀为 `-1`，且未明确文件名是在启动时立即落盘占位还是在首次 500 ms 停笔时才创建。若仅在内存中分配且同秒启动两个实例，两者均检测到目录中无 `YYYYMMDD-HHMMSS.md`，随后在首次自动保存时通过 `rename` 静默覆盖彼此；若第 3 次冲突发生，仅有 `-1` 后缀规则无法继续递增。
  2. **越界与范围漂移**：`E01-REQ-09` 包含 `or New is triggered`，但 Topbar New 属于 Story 1.3 范围，规格未界定 Story 1.2 是仅提供命名辅助接口还是触发了未定义的 UI 入口。
  3. **跨文件系统原子重命名失败与残留污染**：`E01-REQ-10` 未规定临时文件必须位于目标 `.md` 同一目录下且使用非 `.md` 隐藏后缀/前缀。若实现方将临时文件建在系统 `/tmp`，`rename` 会因跨卷（`EXDEV`）失败；若临时文件仍以 `.md` 结尾或崩溃残留，将污染用户目录。此外，仅对临时文件 `fsync` 而不对父目录 `fsync`，断电后新目录项仍可能丢失。
- **对应加固**：
  - 明确 `E01-REQ-09` 冲突后缀为递增序列（`-1`、`-2`……`-N`），并规定新建空白文档的落盘/占位时机（例如：首次输入触发保存时以 `create_new` 原子占位或启动即按序预留且明确空文件处理策略），同时注明 `New` 触发指暴露给后续 Story 调用的命令/逻辑而非在本 Story 实现 Story 1.3 的 Topbar 按钮。
  - 在 `E01-REQ-10` 明确临时文件必须创建在目标存储目录内（如隐藏前缀 `.tmp-...` 且不以 `.md` 结尾），`fsync` 文件后执行原子重命名并对父目录执行同步（POSIX 下 `fsync` 目录）。

### Step 3：攻击 `config.json` 共享状态——利用分栏拖拽高频写入与部分覆写破坏 Story 1.1 配置
- **攻击步骤**：
  1. `E01-REQ-07` 与 `Verification` 第 1 行要求将分栏比例持久化到 `~/.markdown-cat/config.json`，而 `Invariants & Boundaries` 规定不得破坏 Story 1.1 的路径校验与弹窗行为。
  2. 攻击/故障路径：若 Story 1.2 在保存分栏比例时直接序列化局部对象覆写 `config.json`，会抹除 Story 1.1 写入的存储路径字段；若在拖拽分隔条（`E01-REQ-06`）的每帧 `mousemove` 同步写入 `config.json` 且未使用原子写，极易与读写交错导致 `config.json` 截断成非法 JSON，进而触发 Story 1.1 启动异常。
  3. 若启动时 `config.json` 中的分栏比例被手动改坏（如 `0.05`、`0.95` 或非数字），规格未定义读取时的兜底钳位逻辑。
- **对应加固**：
  - 明确对 `config.json` 的更新必须采用“读取现有配置 → 仅更新分栏比例字段 → 原子写入”，严禁覆盖其他字段；拖拽过程中仅更新内存布局，在拖拽结束（`pointerup`）或双击重置后防抖持久化；启动读取时将比例钳位到 `25%–75%`（非法值回退 `50%`）。

### Step 4：攻击防抖保存与失败恢复状态机——抢在 500 ms 前关闭窗口丢数据，或制造错乱的保存状态指示
- **攻击步骤**：
  1. **防抖窗口丢数据**：用户快速输入后在 500 ms 内关闭窗口，由于 `E01-REQ-10` 仅由“停笔 500 ms”触发，最后一段编辑直接丢失。
  2. **乱序回包假阳性**：用户在保存 #1（`保存中…`）尚未完成时继续输入，#1 完成后把状态置为 `已自动保存`，覆盖了内存中仍有未保存变更（dirty）的事实，误导用户关闭应用。
  3. **失败恢复断链**：`E01-REQ-11` 仅提及 `missing or read-only storage`，未覆盖磁盘满（`ENOSPC`）或文件被外部占用等常见 I/O 失败；且 `E01-REQ-11` 只写了“可点击的失败徽标”，未定义点击后（如在 Story 1.1 路径弹窗重新选定有效目录后）是否自动把内存中保留的未保存内容立即写入新目录并清除红标，存在“修好路径但内容仍未落盘”的断链。
- **对应加固**：
  - 补充窗口关闭前对未保存（dirty）缓冲区的立即刷新（flush）机制与单调递增版本号校验（仅当返回版本号等于最新编辑版本号时才更新为 `已自动保存`）。
  - 将 `E01-REQ-11` 失败条件扩展为通用写盘失败（含无权限、路径缺失、磁盘空间不足等），并明确点击失败徽标打开路径弹窗且确认新有效路径后，立即触发一次原子自动保存以落盘内存内容。

### Step 5：攻击性能与验收标准——用空洞基准测试和未对齐的 `Verification` 掩盖真实卡顿与漏测
- **攻击步骤**：
  1. `E01-REQ-08` 要求 10,000 字符文档在 30 ms 内更新预览，但 `Verification` 第 2 行仅写 `EditorView.updateListener benchmark`。实现方只需在 `updateListener` 中统计 `md.render(doc)` 的纯字符串解析耗时（或用 10,000 个纯字母 `a` 测试）即可达标，而忽略 `innerHTML` 挂载 + 真实复杂 Markdown（表格、嵌套列表、代码块）导致的浏览器主线程重排卡顿。
  2. 需求与验证表存在多处脱节：`Verification` 第 4 行断言顶部栏显示 `保存中…` → `已自动保存`，第 5 行断言点击失败徽标打开路径弹窗，但这两项关键交互在 `E01-REQ-10` 与 `E01-REQ-11` 正文中均未写明。
- **对应加固**：
  - 在 `Verification` 第 2 行明确测试样本构成（含标题、嵌套列表、表格、代码块的 10,000 字符真实 Markdown）及计时边界（从输入事件触发到预览 DOM 更新完成 ≤ 30 ms）。
  - 将 `保存中…` → `已自动保存` 状态文案与“点击失败徽标打开路径配置弹窗”补回 `E01-REQ-10` / `E01-REQ-11` 正文，使需求与验证表严格一一对应。

## Findings

1. **位置**：`Requirements` — `E01-REQ-06`、`E01-REQ-08`；`Verification` 第 2 行后
   - **存在的问题或缺失**：未定义 `markdown-it` 渲染的安全边界。在 Tauri v2 WebView 中，若允许原始 HTML（`html: true`）或未过滤 `javascript:` 等危险协议，恶意 Markdown 内容可直接触发 XSS 并调用 Tauri IPC。
   - **具体修改建议**：在 `E01-REQ-06` 补充“`markdown-it` 禁用原始 HTML 或经白名单清洗并拦截危险链接协议”，并在 `Verification` 新增一条 XSS 载荷渲染测试（验证脚本不执行）。

2. **位置**：`Requirements` — `E01-REQ-09`；`Verification` 第 3 行
   - **存在的问题或缺失**：① 冲突后缀仅写了 `-1`，未说明同秒第 3 次及以上冲突如何递增；② 提及 `or New is triggered`，与 Story 1.3 的 Topbar New 边界不清；③ 未说明文件名是在启动时立即落盘占位还是首次保存时创建，存在并发覆写或产生大量 0 字节空文件的歧义；④ `Verification` 仅用 `Unit test on naming helper` 无法验证真实磁盘并发冲突。
   - **具体修改建议**：将 `E01-REQ-09` 修改为递增冲突后缀（`-1`、`-2`……），明确文件创建/占位时机及与 Story 1.3 `New` 触发接口的边界（仅提供命名逻辑/命令，不实现 Story 1.3 按钮 UI），并在 `Verification` 增加基于真实临时目录的多次连续/并发命名集成测试。

3. **位置**：`Requirements` — `E01-REQ-10`；`Verification` 第 4 行
   - **存在的问题或缺失**：① 未限定原子写入的临时文件必须与目标 `.md` 同目录且使用非 `.md` 隐藏命名，跨分区 `rename` 会失败或残留 `.md` 垃圾文件；② 未规定窗口关闭前对未满 500 ms 防抖缓冲区的强制落盘（flush）及并发保存时的脏状态版本号校验；③ `Verification` 要求的 `保存中…` → `已自动保存` 状态反馈在 `E01-REQ-10` 正文中缺失。
   - **具体修改建议**：在 `E01-REQ-10` 补充同目录隐藏临时文件、退出前 flush 未保存变更、基于编辑版本号的状态更新规则，以及 `保存中…` → `已自动保存` 状态提示需求。

4. **位置**：`Requirements` — `E01-REQ-11`；`Verification` 第 5 行
   - **存在的问题或缺失**：① 失败触发条件仅列举 `missing or read-only storage`，遗漏磁盘满（`ENOSPC`）等常见写入错误；② 正文仅写 `clickable failure badge`，未说明点击后的行为（而 `Verification` 写了 `click opens path modal`）；③ 未定义用户通过路径弹窗修复存储目录后，如何将内存中保留的未保存内容自动重新落盘并清除失败徽标。
   - **具体修改建议**：将 `E01-REQ-11` 改为覆盖所有写入失败场景，明确点击红色失败徽标打开 Story 1.1 路径配置弹窗，且当有效路径确认后立即对内存缓冲区执行一次原子保存并恢复正常状态。

5. **位置**：`Requirements` — `E01-REQ-06`、`E01-REQ-07`；`Invariants & Boundaries`；`Verification` 第 1 行
   - **存在的问题或缺失**：① `E01-REQ-07` 仅在双击重置时说明持久化，`E01-REQ-06` 未说明拖拽分栏结束时是否也持久化，而 `Verification` 第 1 行同时测试了拖拽与双击的持久化；② 未约束写入 `config.json` 必须保留 Story 1.1 的既有字段并采用原子写，存在拖拽高频写坏或覆写丢失 `storagePath` 的风险；③ 未规定启动读取 `config.json` 时异常分栏比例的钳位与回退值。
   - **具体修改建议**：明确拖拽结束（`pointerup`）与双击重置均以“读-改-原子写”方式仅更新 `config.json` 中的分栏比例字段，并在启动加载时将比例钳位至 `25%–75%`（无效值默认 `50%`）。

6. **位置**：`Verification` 第 2 行（`E01-REQ-08`）
   - **存在的问题或缺失**：`EditorView.updateListener benchmark` 未界定测试文档结构（纯文本 vs. 复杂 Markdown 语法）及是否包含 DOM 挂载（`innerHTML`）耗时，容易通过仅测 `md.render` 纯函数或单调字符串而掩盖真实交互卡顿。
   - **具体修改建议**：在 `Verification` 第 2 行明确使用包含标题、嵌套列表、表格与代码块的 10,000 字符混合 Markdown 夹具，并测量从 `updateListener` 触发到右栏预览 DOM 更新完成的端到端耗时 ≤ 30 ms。
