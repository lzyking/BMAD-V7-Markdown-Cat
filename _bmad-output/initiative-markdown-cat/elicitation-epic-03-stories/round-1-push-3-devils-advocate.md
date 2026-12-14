# Round 1 - Push 3: Devil's Advocate

如果把这 3 份 Story 直接交给开发与测试人员，**整个交付会在“看似严谨、实则关键机制悬空”的接缝处崩盘**。这组草案**最脆弱的环节**，在于它用“需求口号”掩盖了跨平台桌面端最棘手的底层现实——尤其是 **Story 3 的 PDF 导出实现路径自相矛盾**，以及 **Story 1/Story 2 在受控 Windows 与 SVG/路径边界上的关键机制真空**：

1. **最致命的断裂点在 Story 3 的 PDF 导出**：`E03-REQ-09` 白纸黑字要求点击导出 PDF 时由 Host“打开带文档文件名的原生保存对话框”，但同一份文档的 `Verification` 却改口为“触发 PDF 打印流（PDF print flow）”，`E03-REQ-11` 又依赖 `@media print` 样式表。在 Tauri（WebView2 / WKWebView）架构下，原生 `window.print()` 呼出的是系统打印对话框，Host 既无法控制“原生保存对话框”与预设文件名，也无法在打印流中自然介入 `E03-REQ-12` 的“缺失 `./assets/` 预警”；如果不用 `window.print()` 而改用自绘/后端生成 PDF，则 `@media print` 样式表直接失效。开发拿到这份 Story 根本不知道该做哪套方案，测试也会在两条互相打架的验收标准前卡死。
2. **受控 Windows 的“真绿色运行”只停留在口号层**：Story 1 反复强调 `--no-bundle` 单文件、零管理员权限、零注册表写入，却只字未提 **WebView2 `UserDataFolder`** 与 **`StorageConfig` 配置文件** 的落盘路径。在受控 Windows 10/11 上，若用户从只读目录（或受限的 Downloads/共享目录）双击 `.exe`，WebView2 默认在可执行文件旁创建 `<app>.WebView2` 缓存目录会直接失败。同时，`E03-REQ-03`（缺少 WebView2 时的离线弹窗）在 Tauri/Wry 启动崩溃链路中的拦截点未定义，验收方法却依赖“Windows 条件单元测试/冒烟测试”——在默认预装 WebView2 的 CI 机器上，这根本无法真实模拟并验证。
3. **安全与路径边界存在“纸面闭环”漏洞**：Story 2 一边把 **SVG** 列入支持格式，一边要求执行 `AD-14` 的**魔数校验（magic-byte）**——但纯文本 XML 结构的 SVG 根本没有固定魔数，且草案对 SVG 携带 `<script>`、`onload` 或外链 `href` 造成的 XSS 与 `INV-3` 离线违规毫无清洗约束；同时，Story 2 在“同级 `assets/`（sibling `assets/`）”与“`<storage_dir>/assets/`”之间混用表述，一旦文档处于子目录，预览和导出就会彻底断链。

---

## Findings

1. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `Requirements (E03-REQ-09, E03-REQ-11)` 与 `Verification (E03-REQ-09)`
   - **What is wrong or missing**: 需求与验收自相矛盾。`E03-REQ-09` 规定选择 HTML **或 PDF** 时 Host 均应“打开带文档文件名的原生保存对话框（native save dialog）”，而 `Verification` 中 `E03-REQ-09` 却写为“打开 HTML 保存对话框 **或触发 PDF 打印流（triggers PDF print flow）**”。若走系统 `window.print()`，无法提供 Host 控制的原生保存对话框及 `<stem>.pdf` 预填文件名；若强行用原生保存对话框写文件，则无法直接复用 WebView 的 `@media print` 浅色纸面渲染。
   - **Proposed change**: 明确 PDF 导出采用 `window.print()` 系统打印流（或平台原生 Print-to-PDF 接口）并同步修改 `E03-REQ-09`：将“原生保存对话框（带 `<stem>.html`）”限定为 HTML 导出，将 PDF 导出明确为“应用 `@media print` 浅色纸面样式并触发系统打印/另存为 PDF 流程”。

2. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `Requirements (E03-REQ-01, E03-REQ-02)` 与 `Verification (E03-REQ-02)`
   - **What is wrong or missing**: 遗漏受控 Windows 单文件运行的两项核心落盘约束：(1) 未指定 WebView2 `UserDataFolder` 与 `StorageConfig` 的可写目录（如 `%LOCALAPPDATA%\MarkdownCat`），当 `.exe` 位于只读目录时 WebView2 初始化会失败；(2) `E03-REQ-02` 要求推荐 `%USERPROFILE%\Documents\MarkdownCat`，但未说明是向前端弹窗返回**展开后的绝对路径**还是字面量，也未处理企业受控机上 OneDrive 重定向或 `Documents` 不可写时的回退逻辑；此外，`Verification` 用“Rust unit test”去验证“Path modal pre-fills（前端弹窗预填）”属于跨层错配。
   - **Proposed change**: 在 `Invariants & Boundaries` 中补充 WebView2 `UserDataFolder` 显式指向用户可写目录的约束；明确 `E03-REQ-02` 由 Rust 后端解析并展开 `%USERPROFILE%` 为绝对路径（不可写时允许弹窗改选）；将 `Verification` 拆分为“Rust 单元测试验证路径解析函数”与“UI 测试验证弹窗预填”。

3. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `Requirements (E03-REQ-03)` 与 `Verification (E03-REQ-03)`
   - **What is wrong or missing**: `E03-REQ-03` 缺少技术拦截边界与可执行的验收方案。Tauri 在 Windows 上若缺失 WebView2 Runtime，`Builder::run()` 会返回错误或由底层触发默认提示，草案未明确是在 `main()` 中捕获 `tauri::Error` 后调用原生 Win32 `MessageBoxW` 离线提示并退出（退出码亦未定义），还是依赖其他机制；且 CI 环境（`windows-latest`）预装了 WebView2 且无权限卸载，所谓“Windows conditional unit/smoke test”无法在自动化流程中真实触发该分支。
   - **Proposed change**: 明确在 `main()` 入口捕获 WebView2 初始化失败错误并弹出离线 `MessageBox`（附带“请联系管理员安装 WebView2 Evergreen Standalone 离线包”的文案与非零退出码）；将 `Verification` 拆分为“构建/启动错误分支单元测试（mock Runtime 缺失错误）”+“无 WebView2 的干净 Win10 虚拟机人工冒烟测试”。

4. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `Requirements (E03-REQ-13, E03-REQ-14)` 与 `Verification (E03-REQ-13, E03-REQ-14)`
   - **What is wrong or missing**: 跨平台验收口径混杂且不可自动化。Story 1 标题与 `Description` 仅围绕 Win10/11 `.exe`，但 `Verification` 突然要求检查 `.exe` / `.app` 体积 `<= 20 MB`（macOS `.app` 是目录包而非单文件，未说明是统计 `.app` 总目录大小还是主二进制大小）；同时 `E03-REQ-13` 写成“每次发布由维护者人工验证”，缺乏可判定的受控环境检查清单（如 macOS Gatekeeper 隔离属性、Windows 非管理员标准账户）。
   - **Proposed change**: 在 `E03-REQ-14` 明确体积校验对象：Windows 检查 `--no-bundle` 生成的 `.exe` 文件大小 `<= 20 MB`，macOS 明确检查主可执行二进制（或 `.app` 包总计）`<= 20 MB` 并写入 CI 字节数断言脚本；将 `E03-REQ-13` 的人工验证细化为具体的发布前离线启动检查清单。

5. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `Requirements (E03-REQ-05)` 与 `Invariants & Boundaries (AD-14)`
   - **What is wrong or missing**: SVG 与 `AD-14` 魔数校验存在根本冲突与安全盲区。PNG/JPG/WebP/GIF 可通过文件头魔数校验，但 SVG 是 XML/UTF-8 文本，没有固定魔数；按“魔数校验”实现要么误杀合法 SVG（如带 UTF-8 BOM 或 XML 声明），要么被伪造文本绕过。更严重的是，SVG 可内嵌 `<script>`、`onload` 事件或外部 `<image href="https://...">`，在预览与后续 HTML 内联导出时存在 XSS 风险并可能违反 `INV-3` 离线/零外网请求约束，而草案完全未提 SVG 清洗或隔离渲染方式。
   - **Proposed change**: 在 `E03-REQ-05` / `AD-14` 中将校验规则区分为“位图（PNG/JPG/WebP/GIF）执行魔数校验”与“SVG 执行合法 UTF-8 XML 解析 + 根标签 `<svg>` 校验，并剥离 `<script>`、`on*` 事件属性与外部 `http(s):` 引用”；同时规定预览与 HTML 导出均通过 `<img>` 标签加载 SVG，禁止直接内联 DOM `<svg>`。

6. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `Requirements (E03-REQ-07)`、`Invariants & Boundaries (AD-12)` 与 `Verification (E03-REQ-07)`
   - **What is wrong or missing**: 存储目录层级自相矛盾。`E03-REQ-07` 与 `Description` 要求复制到“同级 `assets/`（sibling `assets/`）”并插入 `./assets/<filename>`，但 `AD-12` 与 `Verification` 却写死为 `<storage_dir>/assets/`。如果用户在 `<storage_dir>` 下创建了子目录（如 `<storage_dir>/notes/a.md`），“同级 `assets/`”会落在 `<storage_dir>/notes/assets/`，这不仅被 `assetProtocol` 的 `<storage_dir>/assets/` 作用域拦截，还会与固定写入 `<storage_dir>/assets/` 的实现产生相对路径断裂。
   - **Proposed change**: 明确工作区路径模型：要么在 `Invariants & Boundaries` 明确当前版本所有 Markdown 文档均扁平存放在 `<storage_dir>` 根目录（使“同级 `assets/`”恒等于 `<storage_dir>/assets/`），要么按当前文档所在目录解析 `assets/` 并将 `assetProtocol` 作用域设为 `<storage_dir>/**/assets/*`（同时在插入相对路径时保持一致）。

7. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `Requirements (E03-REQ-04, E03-REQ-08)`
   - **What is wrong or missing**: 剪贴板图片命名与特殊文件名处理缺失。(1) `E03-REQ-04` 支持粘贴剪贴板图像数据，但剪贴板位图没有原始文件名，未定义默认命名格式（如 `paste-<timestamp>.png`）及编码格式，若固定用单一默认名会导致每次粘贴都触发 `E03-REQ-08` 重名告警；(2) `E03-REQ-08` 未说明递增后缀遇到 `diagram-1.png` 也已存在时是否继续顺延（`-2`, `-3`），以及在 Windows 大小写不敏感文件系统上的判重规则；(3) 原文件名含空格、`#` 或 `()` 时直接拼入 `![alt](./assets/<filename>)` 会破坏 Markdown 图片解析。
   - **Proposed change**: 补充剪贴板粘贴默认命名规则（如 `pasted-YYYYMMDD-HHMMSS.png`）；在 `E03-REQ-08` 明确“按 `-1, -2, ...` 递增至首个不冲突文件名（Windows 下按大小写不敏感比对）”；在 `AD-14` 路径清洗中增加对文件名空格及 Markdown 保留字符的规范化（如替换为 `-` 或 URL 编码）。

8. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `Requirements (E03-REQ-10, E03-REQ-12)` 与 `Verification (E03-REQ-10, E03-REQ-12)`
   - **What is wrong or missing**: (1) `E03-REQ-12` 在 PDF 导出场景下缺少触发机制：若 PDF 走 `window.print()`，Rust Host 并未读取 `./assets/` 文件，无法得知图片是否缺失并弹出预警；(2) `E03-REQ-10` 要求 HTML 导出“无外部网络链接”，未明确当用户 Markdown 中本就写了 `https://...` 外链图片或 `../` 越权路径时，是剥离/保留占位还是报错；(3) `Verification E03-REQ-10` 仅验证 `data:image/png;base64,...`，未覆盖 SVG 的特殊 MIME 类型 `data:image/svg+xml;base64,...`（错误使用 `image/svg` 会导致浏览器无法渲染）。
   - **Proposed change**: 为 PDF 导出增加导出前（调用 `window.print()` 前）的 Host 侧 `./assets/` 引用预检 IPC，检测到缺失文件时先弹非阻塞提示再允许继续打印；在 `E03-REQ-10` 明确对文档内既有的 `http(s)://` 外链与越权 `../` 路径的处置策略（如原样保留提示或替换为失效占位），并在 `Verification` 中补充 `.svg` 的 `data:image/svg+xml;base64,...` 断言用例。
