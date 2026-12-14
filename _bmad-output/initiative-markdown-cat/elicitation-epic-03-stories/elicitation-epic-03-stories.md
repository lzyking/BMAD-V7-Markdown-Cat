# Advanced Elicitation Report — epic-03 Stories

## Target
- `_bmad-output/initiative-markdown-cat/tickets/epic-03/tickets/story-win10-11-portable-build-and-default-storage-path.md` (S1)
- `_bmad-output/initiative-markdown-cat/tickets/epic-03/tickets/story-portable-image-insertion-and-assets-preview.md` (S2)
- `_bmad-output/initiative-markdown-cat/tickets/epic-03/tickets/story-topbar-self-contained-html-and-light-paper-pdf-export.md` (S3)

---

## Round 1

### Push Files
- `round-1-push-1-edge-case-sweep.md`
- `round-1-push-2-pre-mortem-analysis.md`
- `round-1-push-3-devils-advocate.md`

### Proposed Revision

1. **S1 · `E03-REQ-03` & `Verification`（Push 1/2/3）**：补齐 Win10/11 缺失或损坏 WebView2 的原生离线拦截
   - **Before**: 仅限定 `IF Windows 10 lacks WebView2 Runtime`，未规定拦截时机、原生提示方式与离线引导禁用，且验收依赖无法在 CI 自动卸载 WebView2 的“Windows conditional unit/smoke test”。
   - **After**: 扩展为 `IF Windows 10/11 lacks a usable WebView2 Runtime at startup`；明确必须在创建 WebView 前通过原生 Win32 `MessageBoxW` 展示离线指引并退出，且构建配置显式禁用在线 WebView2 bootstrapper/downloader；验收拆分为“Rust 错误分支单元测试（mock 缺失错误）”+“无 WebView2 干净 Win10 虚拟机人工冒烟测试”。

2. **S1 · `E03-REQ-01`, `E03-REQ-02` & `Invariants & Boundaries`（Push 1/2/3）**：明确 WebView2 `UserDataFolder` 与默认路径解析/回退
   - **Before**: 未指定 WebView2 用户数据目录落盘位置，也未说明 `%USERPROFILE%\Documents` 被重定向/不可写或 `StorageConfig` JSON 损坏时的降级策略，且用 `Rust unit test` 验证前端弹窗预填。
   - **After**: 显式约束 WebView2 `UserDataFolder` 与 `StorageConfig` 仅写入用户可写目录（严禁写入 `.exe` 所在只读目录或注册表）；`E03-REQ-02` 由 Rust 后端解析展开绝对路径（或 Known Folder）并校验可写性，损坏配置重置并弹窗推荐；验收拆分为“Rust 路径解析单测”与“UI 弹窗预填测试”。

3. **S1 · `E03-REQ-13`, `E03-REQ-14` & `Verification`（Push 1/2/3）**：统一跨平台体积单位与检查口径
   - **Before**: `20 MB` 未明确二进制/十进制，且 `Verification` 将 `.exe` 与 `.app` 并列检查 `<= 20 MB`。
   - **After**: 明确精确字节上限（`<= 20 MiB` / `20,971,520 bytes`），区分 Windows `--no-bundle` 单 `.exe` 体积与 macOS 目标架构产物（`.app` 主二进制或整包）的 CI 检查口径，并细化 `E03-REQ-13` 发布前离线检查清单。

4. **S2 · `E03-REQ-05` & `Invariants & Boundaries (AD-14)`（Push 1/2/3）**：区分位图魔数校验与 SVG XML 安全清洗
   - **Before**: 统一要求所有支持格式（含 SVG）做魔数校验，未覆盖 0 字节文件与 SVG 内嵌 `<script>`/`on*`/外链 XSS 风险。
   - **After**: 拆分为“位图（PNG/JPG/WebP/GIF）校验二进制魔数与非零长度”与“SVG 校验合法 UTF-8 XML 及 `<svg>` 根标签，并剥离 `<script>`、`on*` 事件与外部 `http(s):` 引用”；规定预览与导出均通过 `<img>` 加载 SVG，禁止直接内联 DOM `<svg>`。

5. **S2 · `E03-REQ-04`, `E03-REQ-07`, `E03-REQ-08`（Push 1/2/3）**：补全剪贴板命名、文件名清洗与连续重名/大小写判重
   - **Before**: 未定义剪贴板无名位图的默认文件名与编码，未清洗空格/括号/Windows 保留字，且未明确 `diagram-1.png` 已存在时的顺延规则与大小写不敏感判重。
   - **After**: 定义剪贴板粘贴默认命名（如 `pasted-YYYYMMDD-HHMMSS.png`）与 10 MiB 校验时机；在 `AD-14` 增加文件名清洗（规范化空格、括号等 Markdown 保留字符与系统保留字）；明确重名按 `-1, -2, ...` 递增至首个可用名称（大小写不敏感比对）。

6. **S2 · `E03-REQ-04`, `E03-REQ-06`（Push 1）**：补齐批量拖入与无活动文档上下文边界
   - **Before**: 未定义一次拖入多图且部分超限/非法时的处理策略，也未定义未打开文档/未配置 `storage_dir` 时的插图行为，图片上限 `10 MB` 未明确 `MiB`。
   - **After**: 规定多图拖入逐张校验、合法项导入并汇总提示失败项；无有效 `storage_dir` 或活动文档时禁用插图并提示；统一图片体积上限为 `10 MiB`（`10,485,760 bytes`）。

7. **S2 · `E03-REQ-07`, `AD-12` & `Verification`（Push 2/3）**：消除“同级 `assets/`”与“`<storage_dir>/assets/`”的路径矛盾
   - **Before**: 需求写拷贝至“同级 `assets/`（sibling `assets/`）”，但 `AD-12` 与 `Verification` 写死 `<storage_dir>/assets/`，子目录文档会导致 `assetProtocol` 越界裂图。
   - **After**: 见下方 **Decisions #2**（二选一统一工作区路径模型与 `assetProtocol` 作用域）。

8. **S3 · `E03-REQ-09`, `E03-REQ-11` & `Verification`（Push 1/2/3）**：消除 PDF 导出原生保存框与打印流的矛盾
   - **Before**: `E03-REQ-09` 要求 HTML 和 PDF 均“打开原生保存对话框”，而 `Verification` 写 PDF“triggers PDF print flow”且 `E03-REQ-11` 依赖 `@media print`。
   - **After**: 见下方 **Decisions #1**（推荐拆分为 HTML 走原生保存对话框，PDF 走 `@media print` + 系统打印/另存为 PDF 流）。

9. **S3 · `E03-REQ-10`, `E03-REQ-12` & `Verification`（Push 1/2/3）**：补齐全格式 MIME 映射、外链/穿越路径处置与 PDF 缺失资源预检
   - **Before**: 验收仅覆盖 PNG Base64，未覆盖 `image/svg+xml` 等 MIME 映射；未明确文档内既有 `http(s)://` 外链或 `../` 越权路径的处置策略；PDF 若走打印流，Host 缺少触发 `E03-REQ-12` 缺失资源预警的时机。
   - **After**: 明确全支持格式（含 `.svg` 的 `data:image/svg+xml;base64,...`）Base64 内联规范；对越权 `../` 路径、不可读/缺失资源及外部 URL 明确跳过/占位策略并合并为单次非阻塞告警；为 PDF 导出增加打印前的 Host 侧 `./assets/` 引用预检。

10. **S3 · `E03-REQ-09`, `E03-REQ-11`（Push 1）**：明确实时内存态导出、取消操作与打印前渲染就绪
    - **Before**: 未说明导出读取内存实时内容还是磁盘文件、取消保存框行为，以及深色主题切换至 `@media print` 时图片加载与代码块/表格对比度保证。
    - **After**: 明确导出基于活动编辑器最新内存内容（无需强制先落盘），取消对话框静默中止；补充打印前等待图片解码完成（`img.complete`）及正文/代码块/表格的浅底深字覆盖要求。

### Decisions for the User
1. **PDF 导出实现路径（Story 3 · `E03-REQ-09`, `E03-REQ-11`）**：
   - 选项 A（推荐）：HTML 导出打开原生保存对话框（`<stem>.html`）；PDF 导出执行缺失资源预检后，应用 `@media print` 浅色纸面样式并调用系统打印对话框（由用户选择“另存为 PDF”）。
   - 选项 B：PDF 导出也打开原生保存对话框并由后端直接生成 `.pdf`（需放弃纯 `@media print` 方案或引入额外渲染引擎，需注意 `20 MiB` 单文件体积约束）。
2. **`./assets/` 目录层级模型（Story 2 · `E03-REQ-07`, `AD-12`）**：
   - 选项 A（推荐）：明确当前工作区文档扁平存放在 `<storage_dir>` 根目录，使“同级 `assets/`”恒等于 `<storage_dir>/assets/`。
   - 选项 B：支持 `<storage_dir>` 下多级子目录文档，按当前文档所在目录解析同级 `assets/`，并将 `assetProtocol` 作用域扩展至 `<storage_dir>/**/assets/*`。

### Set Aside
- 无（所有发现均已归并至上述 10 项修订建议或 2 项架构/交互决策）。

### Resolution (Round 1)
- **Applied**: Changes 1, 2, 3, 4, 5, 6, 7, 8, 9, 10
- **Decisions Adopted**:
  - Decision #1: 方案 A（HTML 原生保存对话框 `<stem>.html`；PDF 预检后 `@media print` + 系统打印/另存为 PDF 流）
  - Decision #2: 方案 A（文档扁平存放于 `<storage_dir>` 根目录，同级 `assets/` 恒等于 `<storage_dir>/assets/`）
- **Rejected**: 无

---

## Round 2

### Push Files
- `round-2-push-1-consistency-check.md`
- `round-2-push-2-assumption-audit.md`
- `round-2-push-3-occams-razor.md`

### Proposed Revision

1. **S1 · `E03-REQ-02`, `E03-REQ-14` & `Verification`（Push 1/2/3）**：消除双轨路径与 macOS 体积口径歧义
   - **Before**: `E03-REQ-02` 并列 `%USERPROFILE%\Documents\MarkdownCat (or the user's Documents Known Folder)`；`E03-REQ-14` 允许 `macOS main binary (or .app bundle as configured)`。
   - **After**: 统一固定为展开 `%USERPROFILE%\Documents\MarkdownCat` 为绝对路径并校验可写性（目录不存在时校验创建/写入能力，不可写时弹窗提示改选）；锁定 macOS 校验对象为目标架构主二进制 `<= 20 MiB`（`20,971,520 bytes`）。

2. **S1 · `E03-REQ-01`, `E03-REQ-03` & `Verification`（Push 2/3）**：去 Win32 API 耦合，补全损坏兜底与配置基准
   - **Before**: 需求中直接写死 `MessageBoxW` 与固定提示文案，且仅覆盖启动前预检、未指定 `UserDataFolder` 与 `StorageConfig` 的用户可写基准。
   - **After**: 收口为可观察契约（“在创建任何 WebView 窗口前及环境初始化失败兜底分支，弹出不依赖 WebView 的系统原生阻塞式离线提示并在零外网请求下干净退出”），验证确认构建禁用在线引导；明确 `UserDataFolder` 与 `StorageConfig` 基于系统用户本地数据目录（不可写时回退）。

3. **S2 · `E03-REQ-05` & `Verification`（Push 1/2/3）**：解决 SVG 清洗与拒绝的自相矛盾、补全 XSS/XXE 防护并去除内部符号
   - **Before**: `E03-REQ-05` 要求剥离 `<script>`/`on*`/`https://` 后导入 SVG，但 `Verification` 却将其列为拒绝用例；`Verification` 硬编码 `import_image_*`、`UNSUPPORTED_IMAGE_FORMAT`、`IMAGE_TOO_LARGE`；SVG 清洗遗漏 `<foreignObject>`、`javascript:`/`data:`、CSS `url(...)` 与实体扩展防护。
   - **After**: 将合法 UTF-8 `<svg>`（含危险节点/外链）改为“清洗剥离后安全导入并在 `<img>` 中渲染”，仅对畸形/非 `<svg>` 根标签 SVG 拒绝；补全 SVG 清洗规则（禁用 `DOCTYPE`/外部实体、剥离 `<foreignObject>`、`javascript:`/`data:text/html` 与 CSS `url(http(s):...)`）；Verification 改为断言可观察结果，移除内部命令/错误码名称。

4. **S2 · `E03-REQ-04`, `E03-REQ-07`, `E03-REQ-08` & `Invariants`（Push 1/2/3）**：细化剪贴板与文件名清洗、消除示例混淆并补全动态 `assetProtocol`
   - **Before**: 剪贴板 1 秒粒度命名易触发连贴重名弹窗；文件名清洗未覆盖 `#`/`?`/`%`/尾部点空格，且示例 `diagram (1).png -> diagram-1.png (or sanitized name)` 与 `-1` 重名后缀混淆；未要求运行时切换 `storage_dir` 动态更新 `assetProtocol` scope。
   - **After**: 剪贴板优先读取原生位图流或本地图片文件，自动命名采用毫秒粒度或静默递增避免连贴频繁弹窗；明确清洗规则（非法/空白/URL 敏感字符替换为 `-` 并折叠）并将示例改为 `my diagram.png` -> `my-diagram.png`；补充约束：`storage_dir` 初始化或切换后动态更新 `assetProtocol` 作用域至 `<storage_dir>/assets/`。

5. **S3 · `E03-REQ-09`, `E03-REQ-10`, `E03-REQ-12`（Push 1/2/3）**：统一异常引用警告口径、明确 HTML 渲染管线与组件边界
   - **Before**: `E03-REQ-10` 与 `E03-REQ-12` 规则割裂（漏掉无效 `./assets/` 与外链 `http(s)://`），`E03-REQ-12` 由 `Host` 展示警告与全篇 `EditorWorkspace` 职责冲突，且未界定 HTML 导出如何避免预览 `asset://` URL 失配。
   - **After**: 统一规则为“仅内联合法 `./assets/` 图片；缺失、`0 B`、不可读、格式损坏的 `./assets/`、`../` 越权路径及外部 `http(s)://` 均不发起读取或外网请求，降级为 alt/占位渲染，由 `Host` 返回异常清单、`EditorWorkspace` 展示单条非阻塞汇总警告”；明确 HTML 导出基于内存 Markdown 原文（或标准 `./assets/` 片段）确定性渲染。

6. **S3 · `E03-REQ-11` & `Verification`（Push 2/3）**：去 DOM/主题名耦合，补全多页打印防截断与源码态兜底
   - **Before**: 需求写死 `img.complete` 与 `Obsidian Studio` 主题名，未处理源码编辑态无预览 DOM 与 `100vh`/`overflow` 容器打印截断为单页的问题。
   - **After**: 替换为“等待所有已渲染图片完成加载/解码（含失败兜底）”与“任意深色主题”；补充硬性要求：PDF 导出挂载独立可打印视图（不受源码/预览模式影响），`@media print` 重置根与滚动容器（`height: auto; overflow: visible`）确保多页长文档不截断。

### Set Aside
- 无（所有发现均已归并至上述 6 项修订建议）。

### Resolution (Round 2)
- **Applied**: Changes 1, 2, 3, 4, 5, 6
- **Rejected**: 无

---

## Round 3

### Push Files
- `round-3-push-1-second-order-thinking.md`
- `round-3-push-2-first-principles-analysis.md`
- `round-3-push-3-red-team.md`

### Proposed Revision

1. **S1 · `E03-REQ-01`, `E03-REQ-02`（Push 1/2/3）**：受控 Windows 路径安全性、确定性回退与无残留探测
   - **Before**: 直接展开 `%USERPROFILE%\Documents\MarkdownCat` 并校验创建/可写性（未防 UNC 网络路径、可能遗留空目录，且回退目录未禁止公共 Temp 及未要求原子写配置）。
   - **After**: 拒绝指向 UNC 网络路径或符号链接的 `%USERPROFILE%`（防止出站 SMB/NTLM 泄露违背 `INV-3`）；采用非破坏性可写探测，不可写时自动回退推荐用户私有应用数据子目录（或留空提示改选）；明确 `UserDataFolder` 与 `StorageConfig` 的私有本地目录确定性回退链（禁止公共 Temp），且 `StorageConfig` 采用原子写入。

2. **S1 · `E03-REQ-03` & `Invariants & Boundaries`（Push 1/3）**：单文件防 DLL 劫持、禁用 WebView2 后台联网与非零退出码
   - **Before**: 仅要求弹出原生离线提示并“exit cleanly”，未明确非零退出码与无残留、静态链接防同目录 DLL 劫持，以及关闭 WebView2 后台联网/遥测。
   - **After**: 明确原生弹窗置顶阻塞、以非零退出码退出且不残留半创建窗口或空目录，Verification 增加“WebView2 部分文件损坏触发初始化兜底”；补充构建静态链接运行库与加载器防 DLL 劫持，并显式关闭 WebView2 后台联网特性。

3. **S2 · `E03-REQ-05` & `E03-REQ-06`（Push 1/2/3）**：SVG 升级为白名单 XML 消毒、限制复杂度/空图，并补全有界读取与 I/O 报错
   - **Before**: SVG 仅做黑名单剥离（易被 `//evil.com`、SMIL `href`、`data:image/svg+xml` 或复杂度炸弹绕过）；未要求读入前有界读取防 OOM、批量上限、I/O 报错提示及切换工作区刷新图片缓存。
   - **After**: 升级为**严格白名单 XML 解析重构**（仅保留静态图形元素与 `#id`/安全位图 Data URI，拒绝复杂嵌套炸弹与清洗后为空的 `<svg>`）；读入前先校验文件大小并有界读取，限制单次批量插入数量；补充 `<storage_dir>/assets/` 创建/拷贝 I/O 报错提示，以及切换 `storage_dir` 时刷新预览缓存防跨工作区串图。

4. **S2 · `E03-REQ-07`, `E03-REQ-08`（Push 1/2/3）**：补全文件名清洗退化兜底、按 stem 拦保留字与串行原子判重
   - **Before**: 文件名清洗未覆盖 `()`、控制字符及 OS 全量非法字符，未明确按 stem 拦截 `CON.png`、清洗后为空回退及无扩展名魔数补全；并发插入可能算出相同 `-1` 覆盖。
   - **After**: 清洗采用安全字符集并按 stem 拦截 Windows 保留设备名，主干为空回退 `image`，无扩展名时按魔数补全小写扩展名；同一工作区内的大小写不敏感判重与磁盘写入必须串行化或原子占位。

5. **S3 · `E03-REQ-10`, `E03-REQ-12` & `AD-14`（Push 1/2/3）**：加固导出路径规范化、HTML 原生标签消毒与资产复检
   - **Before**: 路径校验仅写 `../` 检查（未防编码穿越/反斜杠/符号链接）；未明确导出对 Markdown 原生 HTML 标签消毒（`<script>`/`<iframe>`）、对 `assets/` 既有文件复核魔数/SVG 清洗，以及是否保留正文普通 `https://` 文本超链接。
   - **After**: 路径校验升级为“URL 解码 + 严格匹配 `./assets/<single-filename>` + OS 真实路径前缀校验（拒绝符号链接）”；HTML 渲染器对原生 HTML 执行白名单消毒（移除脚本/外部媒体加载标签，保留普通文本超链接），导出阶段复核 `./assets/` 魔数/大小/SVG 白名单清洗并限制内联总资产内存预算。

6. **S3 · `E03-REQ-09`, `E03-REQ-11`, `E03-REQ-12`（Push 1/2）**：阻断 PDF 视图外链请求、明确警告/打印时序与打印视图生命周期
   - **Before**: PDF 挂载可打印视图时未先过滤 DOM 中的外链 `<img src="https://...">`（可能触发 WebView 隐式外网请求）；未定义汇总警告与模态打印框的展示时序、防重入锁、解码超时/高像素兜底及打印后卸载恢复。
   - **After**: 前端挂载 PDF 可打印视图前必须依据预检与白名单将外链/异常图片替换为离线占位；明确先展示汇总警告再拉起打印、导出防重入锁与图片解码超时/像素保护；临时打印视图 `@media screen` 隐藏并在打印结束/取消/异常时安全卸载恢复原编辑模式与滚动位置。

### Set Aside
- 无（所有发现均已归并至上述 6 项修订建议）。

### Resolution (Round 3)
- **Applied**: Changes 1, 2, 3, 4, 5, 6
- **Rejected**: 无
