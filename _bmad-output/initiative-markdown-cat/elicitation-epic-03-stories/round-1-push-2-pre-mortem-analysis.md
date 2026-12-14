# Round 1 - Push 2: Pre-mortem Analysis

### 事前验尸分析（Pre-mortem Analysis）

**背景假设**：epic-03（Win10/11 绿色单文件适配、便携图片插入与 HTML/PDF 导出）已按当前 3 份 Story 草案完成开发、通过单元测试并打包发布，但在受控 Windows 10/11 企业终端与 MacBook Pro 实机验收时接连失败。以下是按时间顺序还原的故障演进与草案根因：

1. **第 1 阶段——Win10 缺失 WebView2 与受控目录启动即崩溃（Story 1 遗漏）**：
   测试人员在一台未预装 WebView2 Runtime 的受控 Windows 10 机器上双击 `--no-bundle` `.exe`。由于 `story-win10-11-portable-build-and-default-storage-path.md` 仅写了“显示离线错误提示”，却未强制要求在 Tauri WebView 初始化之前使用原生 Win32 API 预检并显式关闭 Tauri 默认的在线 WebView2 引导下载器，程序直接弹出英文的在线下载提示并尝试联网，随后在断网环境下报错退出。紧接着在另一台已装 WebView2 的受控 Win10 上，程序默认尝试在只读运行目录旁创建 `EBWebView` 用户数据目录或写入系统默认位置，触发权限异常；同时部分终端的 `%USERPROFILE%\Documents` 被企业组策略重定向或无写权限，而 Story 1 未定义路径不可写时的降级与校验，导致初始化弹窗推荐了一个无法创建的目录。
2. **第 2 阶段——CI 体积门禁口径撕裂（Story 1 模糊）**：
   macOS 构建产物在 CI 上频繁触发 `<= 20 MB` 报警。由于 Story 1 的 `E03-REQ-14` 与 `Verification` 混用了 `.exe` 与 `.app` 的统计口径，未明确 macOS 究竟检查 `.app` 整体包体还是内部单架构主可执行文件，也未说明是否允许 Universal Binary，导致构建流水线与发布验收互相打架。
3. **第 3 阶段——SVG 插入被误杀、粘贴无名、子目录预览全裂（Story 2 矛盾与遗漏）**：
   作者在编辑器中拖入一个合法的 `.svg` 架构图，却被后端按光栅图魔数校验直接拦截为 `UNSUPPORTED_IMAGE_FORMAT`；而从截图工具复制图片执行 `Ctrl+V` 粘贴时，因 Story 2 未定义剪贴板无文件名的内存图片如何命名与校验大小，前端与后端对默认文件名各写一套。更严重的是，当作者打开 `<storage_dir>/notes/design.md` 子目录文档并插入图片时，由于 Story 2 需求写了“拷贝到同级 `assets/`（即 `notes/assets/`）”，而 `Invariants & Boundaries` 与 `Verification` 却写死“限定 `assetProtocol` 仅允许 `<storage_dir>/assets/`”，导致图片虽拷贝成功，预览区却因协议越界被拦截而全部裂图；同时在 Windows NTFS 下，插入与已有 `Diagram.png` 仅大小写不同的 `diagram.png` 时直接覆盖了原文件。
4. **第 4 阶段——PDF 导出需求与实现打架、HTML 导出外链与缺失资源失控（Story 3 矛盾与遗漏）**：
   测试人员点击顶栏 `导出 -> PDF`，期待按 `E03-REQ-09` 弹出原生文件保存对话框，结果界面直接拉起了系统打印面板；原来开发按 `Verification` 中的 `triggers PDF print flow`（`window.print()`）实现，而测试按 `Requirements` 中的 `open a native save dialog` 验收，双方当场卡死。随后在导出自包含 HTML 时，若文档中原本带有网络图片链接，或引用的 `./assets/missing.png` 已丢失，因 Story 3 未明确外部 URL 的处理策略、SVG 的 Base64 MIME 规范以及缺失资源警告的弹窗交互与 `<img>` 回退占位，导致产物被判“含外部链接”而验收失败。

---

## Findings

1. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `Requirements (E03-REQ-03)` & `Verification`
   - **What is wrong or missing**: 仅要求“在缺少 WebView2 Runtime 时显示离线错误提示且不发外网请求”，但未规定**检测时机与实现层级**（必须在 Tauri 创建 WebView 窗口之前通过原生 Win32 预检，且显式禁用 Tauri 默认的在线 WebView2 下载引导），也未明确提示文案中应包含的离线指引信息。
   - **Proposed change**: 在 `E03-REQ-03` 或 `Invariants & Boundaries` 中补充：必须在创建 WebView 前执行原生离线预检并关闭在线安装引导（如 `webviewInstallMode` 设为离线跳过），若缺失则弹出原生离线提示框（含联系管理员或离线安装 WebView2 的说明）并安全退出；在 `Verification` 中补充检查构建配置确认未启用在线 bootstrapper/downloader。

2. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `Requirements (E03-REQ-01, E03-REQ-02)` & `Invariants & Boundaries`
   - **What is wrong or missing**: 未约束 WebView2 `UserDataFolder`（`EBWebView`）与 `StorageConfig` 的落盘目录策略（若受控机 `.exe` 所在目录只读，默认行为可能失败或写入非预期路径）；且 `E03-REQ-02` 硬编码推荐 `%USERPROFILE%\Documents\MarkdownCat`，未说明当 `Documents` 被企业策略重定向或不可写时的解析方式（Known Folder vs 环境变量拼接）与路径可写性校验。
   - **Proposed change**: 补充约束：明确 WebView2 数据目录与 `StorageConfig` 的非注册表、用户可写路径解析规则（优先解析系统 Documents Known Folder，若不可写则允许用户在路径弹窗中修改并校验可写性），严禁写入程序只读安装目录或注册表。

3. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `Requirements (E03-REQ-14)` & `Verification`
   - **What is wrong or missing**: `E03-REQ-14` 要求单文件体积 `<= 20 MB`，但 `Verification` 将 `.exe` 与 macOS `.app` 并列检查 `<= 20 MB`，未明确 macOS 下的统计口径（`.app` 目录总大小 vs 内部单架构 Mach-O 可执行文件）以及是否限定单架构构建，极易导致跨平台 CI 验收标准歧义。
   - **Proposed change**: 在 `E03-REQ-14` 和 `Verification` 中明确区分平台口径：Windows 检查 `--no-bundle` 单 `.exe` 体积 `<= 20 MB`；macOS 明确目标架构（如 Apple Silicon `aarch64`）并注明检查 `.app` 打包体还是主二进制文件 `<= 20 MB`。

4. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `Requirements (E03-REQ-05)` & `Invariants & Boundaries`
   - **What is wrong or missing**: 统一要求对 `PNG, JPG, JPEG, WebP, GIF, SVG` 执行魔数（magic-byte）校验，但 SVG 是 XML 文本格式，**不存在固定二进制魔数**；按二进制魔数校验会误杀合法 SVG，而不做 XML/XSS 安全检查则可能允许恶意 `<script>` 或事件属性通过。
   - **Proposed change**: 在 `E03-REQ-05` 与 `AD-14` 约束中拆分校验规则：光栅图（PNG/JPG/JPEG/WebP/GIF）校验文件头魔数与扩展名一致；SVG 校验合法 UTF-8 XML 且根节点为 `<svg>`，并拒绝/剥离 `<script>` 与内联事件处理器（`on*`）。

5. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `Requirements (E03-REQ-07)`, `Invariants & Boundaries`, `Verification`
   - **What is wrong or missing**: 路径语义存在内部矛盾：`E03-REQ-07` 要求拷贝到**同级 `assets/`**（sibling `assets/`）并插入 `./assets/<filename>`，而 `Invariants & Boundaries` 与 `Verification` 却写死“拷贝到 `<storage_dir>/assets/` 且 `assetProtocol` 仅限定 `<storage_dir>/assets/`”。一旦文档位于 `<storage_dir>` 子目录，同级 `assets/` 与 `<storage_dir>/assets/` 不一致，必然导致预览裂图。
   - **Proposed change**: 二选一并全局统一表述：若仅支持扁平文档结构，明确 `E03-REQ-07` 为“统一拷贝至 `<storage_dir>/assets/`”；若支持子目录文档，则明确 `assetProtocol` 作用域覆盖 `<storage_dir>` 下各文档的同级 `assets/` 目录，且后端与前端相对路径解析保持一致。

6. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `Requirements (E03-REQ-04, E03-REQ-08)` & `Verification`
   - **What is wrong or missing**: `E03-REQ-04` 包含剪贴板粘贴（无原始文件名），但未规定粘贴图片的默认命名与格式转换规则；`E03-REQ-08` 未规定路径/文件名清洗规则（空格、中文、非法字符）及 Windows/macOS 大小写不敏感文件系统下的重名判断（如 `Diagram.png` 与 `diagram.png`）。
   - **Proposed change**: 补充剪贴板无名图片的默认命名格式（如 `pasted-image-<timestamp>.png`）及 10 MB 校验时机（编码后落盘前）；明确文件名清洗为安全字符集，并在判重追加 `-1`、`-2` 时采用大小写不敏感匹配。

7. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `Requirements (E03-REQ-09, E03-REQ-11)` & `Verification`
   - **What is wrong or missing**: `E03-REQ-09` 规定选择 HTML **或 PDF** 时 Host 均应“open a native save dialog”，但 `Verification` 却写 PDF 为“triggers PDF print flow”。在 Tauri 单文件无无头浏览器引擎的约束下，若走 `window.print()` 系统打印流则不会先弹应用原生保存对话框，需求与验收自相矛盾，且未定义打印流与缺失资源警告（`E03-REQ-12`）的先后时序。
   - **Proposed change**: 明确区分两条导出链路：HTML 导出打开原生保存对话框（`<stem>.html`）并由 Host 写入自包含文件；PDF 导出触发前端应用浅色纸面 `@media print` 样式并调用系统打印对话框（用户选择另存为 PDF），同时规定必须在调用打印前完成 `./assets/` 缺失校验与提示。

8. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `Requirements (E03-REQ-10, E03-REQ-12)` & `Verification`
   - **What is wrong or missing**: `E03-REQ-10` 要求“无外部网络链接”，但未说明文档正文若已包含 `http(s)://` 外部图片链接时应如何处理（保留并提示、剥离还是替换为占位）；也未明确 SVG 在 HTML 中的 Base64 MIME 类型（`data:image/svg+xml;base64,...`），以及 `E03-REQ-12` 缺失 `./assets/` 图片时导出 HTML/PDF 中的图片占位表现与多图缺失时的合并提示方式。
   - **Proposed change**: 补充规范：明确自包含 HTML 导出自身模板零外链，并对文档内已有 `http(s)://` 图片给出明确策略（如保留链接但不发请求或提示）；明确全支持格式的 `data:<mime>;base64,...` 映射；规定多张图片缺失时合并为单次非阻塞提示，并在导出结果中保留带 `alt` 的占位或原相对路径。
