# Round 3 - Push 2: First Principles Analysis

### 第一性原理分析（First Principles Analysis）

#### 1. 剥离的隐含假设（The Assumptions Stripped）
审视这 3 份 Story 草案，可以剥离出以下未经验证的隐含假设：
- **假设 A（字符串黑名单等同于路径与网络隔离）**：草案假设在导出校验时检查 `../` 和 `http(s)://` 即可阻断越权读取与外链请求（Story 3 `E03-REQ-12`），却忽略了 URL 编码穿越（`%2e%2e`）、本地绝对路径/`file://` URI、符号链接逃逸，以及 Markdown 原生 HTML 块（如 `<img src="https://...">`）和前端可打印视图 DOM 自身触发的隐式外链请求。
- **假设 B（入库清洗即可保证出库安全）**：草案假设图片只在插入时经过 Story 2（`E03-REQ-05`）的魔数/SVG XSS 清洗与 `10 MiB` 限制，后续 `<storage_dir>/assets/` 中的文件就天然安全且合规；忽略了用户外部拷入或跨工作区复用 `assets/` 时，未清洗的 SVG 或超大文件在导出链路上的穿透风险。
- **假设 C（`window.print()` 与临时视图挂载是瞬时同步的）**：Story 3（`E03-REQ-11`）假设在源码模式下挂载可打印视图、等待图片解码后触发系统打印即可完成 PDF 导出，忽略了 WebView2/WKWebView 打印后台假脱机（spooling）与 React 组件卸载时机之间的异步竞争，以及坏图 `decode()` 阻塞打印流程的超时边界。
- **假设 D（环境目录与文件名清洗总能收敛到有效值）**：Story 1（`E03-REQ-01`/`E03-REQ-02`）假设回退目录不言自明且探测创建 `%USERPROFILE%\Documents\MarkdownCat` 无副作用；Story 2（`E03-REQ-07`）假设字符替换后文件名仍保留有效主干与扩展名，且磁盘写入不会失败。

#### 2. 不可动摇的事实底座（The Truths That Remain）
- **受控离线环境约束**：Windows 10/11 无管理员权限、零注册表写入、零系统受保护目录写入，全程零外网请求（INV-1, INV-2, INV-3）；`--no-bundle` 单文件上限 `20 MiB`（AD-11）。
- **扁平存储与权限最小化**：所有文档位于 `<storage_dir>` 根目录，图片统一在 `<storage_dir>/assets/`，`assetProtocol` 严格限定于当前 `<storage_dir>/assets/`（AD-12）。
- **WebView 渲染物理特性**：`<img>` 标签在浏览器内核中不会执行 SVG 内的 `<script>` 或 `on*` 事件，但任意指向 `http(s)://` 的 `<img src>` 或 CSS `url()` 在挂载进 DOM 的瞬间就会由内核发起真实网络请求；系统打印对话框/PDF 生成依赖打印期间 DOM 与样式持续存活。
- **文件系统物理特性**：Windows `CON`/`PRN`/`NUL` 等保留名（含带扩展名形式如 `CON.png`）与大小写不敏感碰撞是 OS 内核级约束；路径安全性只能通过规范化真实路径（`canonicalize`）后的前缀包含关系来保证，不能靠词法黑名单。

#### 3. 重建后的结构性审视（The Approach Rebuilt）
从上述事实底座出发，现有 3 份草案的整体架构（单文件无安装 + 预检/兜底离线提示 + 插入清洗拷贝 + Host 确定性 HTML Base64 导出 + 浅色纸面 `@media print` PDF 导出）是成立的，但在**离线外链零触发（Frontend PDF 视图 & Raw HTML）、路径规范化防御、打印视图生命周期、以及存储/命名边界退化**四处存在具体缺口，需在下方 Findings 中补齐。

---

## Findings

1. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — Requirements (`E03-REQ-11`, `E03-REQ-12`) & Verification (`E03-REQ-11`, `E03-REQ-12`)
   - **What is wrong or missing**: `E03-REQ-12` 仅要求 **Host** 在 HTML 导出或 PDF 预检时跳过读取/拉取外部 `http(s)://` 图片并返回问题列表；但 `E03-REQ-11` 的 PDF 导出由前端 `EditorWorkspace` 挂载可打印视图并由 WebView 渲染。若 Markdown 中包含 `![alt](https://...)` 或原生 HTML `<img src="https://...">`，前端直接挂载 DOM 仍会触发 WebView 发起外网请求，违反 `INV-3` 完全离线原则。
   - **Proposed change**: 在 `E03-REQ-11` 与 `E03-REQ-12` 中明确要求：`EditorWorkspace` 在挂载 PDF 可打印视图前，必须依据 Host 预检结果（及前端 URL 白名单校验）将所有非有效 `./assets/` 的图片引用（含 `http(s)://`、`../`、本地绝对路径及缺失/损坏项）在 DOM 渲染层替换为离线 alt/占位元素，严禁将外部或越权 URL 写入 `<img src>`。

2. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — Requirements (`E03-REQ-10`) & Invariants & Boundaries
   - **What is wrong or missing**: `E03-REQ-10` 要求确定性渲染实时 Markdown 并“不发起或保留外部网络链接”，但 CommonMark/GFM 允许内联原生 HTML（如 `<img src="https://...">`、`<iframe src="...">`、`<script>`）。若 Host 的 Markdown 渲染器允许原生 HTML 透传而不做清洗，导出的 `.html` 仍会保留外链或活动脚本。此外，对于外部直接放入 `<storage_dir>/assets/`（未经过 Story 2 插入流程）的 SVG 文件，Story 3 未明确导出时是否复用 Story 2 的 SVG 清洗与 `10 MiB` 上限校验。
   - **Proposed change**: 在 `E03-REQ-10` 补充：Host 确定性 HTML 渲染器必须禁用或清洗危险/外链原生 HTML 标签（剥离 `<script>`、`<iframe>` 及含外部 `http(s):` 的媒体属性）；在 `E03-REQ-10` 与 `E03-REQ-12` 明确导出/预检对 `./assets/` 文件复用 `<= 10 MiB` 体积校验，并在 Base64 内联 SVG 前执行与 `E03-REQ-05` 一致的 SVG XML 消毒。

3. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — Requirements (`E03-REQ-12`) & Invariants & Boundaries (`AD-14`)
   - **What is wrong or missing**: `E03-REQ-12` 与 `AD-14` 仅表述“fails `../` path-traversal checks, or is an external `http(s)://` URL”。从文件系统安全第一性原理看，仅检查 `../` 无法防御 URL 编码穿越（`./assets/%2e%2e/secret.png`）、本地绝对路径（`C:\...`、`/etc/passwd`、`file:///...`）、`data:`/`javascript:`/`blob:` URI，以及 `<storage_dir>/assets/` 内部指向外部的符号链接/目录联接（junction）。
   - **Proposed change**: 在 `E03-REQ-12` 与 `Invariants & Boundaries` 中将路径校验明确为：先校验 Markdown 引用严格匹配 `./assets/<single-filename>`（禁止子目录、URL 编码穿越段、协议头及绝对路径），再对目标文件执行 OS `canonicalize()` 并断言其严格位于 `canonicalize(<storage_dir>/assets/)` 目录前缀之下。

4. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — Requirements (`E03-REQ-11`)
   - **What is wrong or missing**: `E03-REQ-11` 要求在源码模式下挂载可打印视图、等待图片加载/解码后触发系统打印，但未定义两项关键运行时约束：(1) 临时挂载的可打印视图在屏幕上如何隐藏（避免源码模式闪现预览界面）以及何时卸载（`window.print()` 返回后若立即卸载，WebView2/WKWebView 打印后台可能采集到空白页）；(2) 损坏或阻塞的图片 `decode()` 若无超时/错误兜底，会永久卡死打印触发。
   - **Proposed change**: 在 `E03-REQ-11` 中补充：临时可打印视图必须通过 `@media screen` 隐藏（仅在 `@media print` 生效）并保持挂载直至打印完成事件或用户关闭导出态（不依赖同步卸载）；图片加载/解码等待必须设置明确的 `onerror` 立即放行与单图/总超时兜底，超时或失败后降级为 alt/占位并继续触发打印。

5. **Location**: `story-portable-image-insertion-and-assets-preview.md` — Requirements (`E03-REQ-06`, `E03-REQ-07`)
   - **What is wrong or missing**: (1) `E03-REQ-07` 的文件名清洗规则仅替换特定字符与 OS 保留名并折叠 `-`，未处理极端退化情形：如主干清洗后为空或仅剩 `-`（如 `###.png` 或 `CON.png`），或无扩展名文件经魔数识别后的扩展名补全；(2) `E03-REQ-06` 仅覆盖了 `0 bytes`、格式错误和 `> 10 MiB` 的拒绝提示，未覆盖 `<storage_dir>/assets/` 创建失败或磁盘只读/权限不足导致拷贝失败时的错误反馈。
   - **Proposed change**: 在 `E03-REQ-07` 补充：若文件名主干清洗后为空或仅含 `-`，回退为确定性默认前缀（如 `image`）；若输入文件缺少扩展名但魔数校验通过，按实际格式补全小写扩展名。在 `E03-REQ-06` 补充：当 `<storage_dir>/assets/` 不可创建或文件拷贝发生 I/O/权限错误时，中止插入并向 `EditorWorkspace` 返回可读错误提示。

6. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — Requirements (`E03-REQ-01`, `E03-REQ-02`)
   - **What is wrong or missing**: (1) `E03-REQ-01` 要求 `UserDataFolder` 与 `StorageConfig` 在不可用时回退到“another user-writable directory”，但未定义确定性的回退顺序与全部不可写时的 fail-closed 行为；(2) `E03-REQ-02` 要求在路径推荐弹窗前验证 `%USERPROFILE%\Documents\MarkdownCat` 的“creation/writability”，在受控 Win10/11（如 OneDrive 文件夹重定向或受控文件夹访问）下若预先创建目录，当用户随后在弹窗中覆盖选择其他路径时，会遗留空目录。
   - **Proposed change**: 在 `E03-REQ-01` 明确 `UserDataFolder` 与 `StorageConfig` 的确定性回退链（如 `%LOCALAPPDATA%\MarkdownCat` -> `%APPDATA%\MarkdownCat` -> `%TEMP%\MarkdownCat`，全部不可写则弹出原生错误提示并退出）；在 `E03-REQ-02` 明确 `%USERPROFILE%` 缺失时的回退及非破坏性可写探测（仅在用户确认采用推荐路径时持久化创建目录，或探测后若用户覆盖且目录为空则清理）。
