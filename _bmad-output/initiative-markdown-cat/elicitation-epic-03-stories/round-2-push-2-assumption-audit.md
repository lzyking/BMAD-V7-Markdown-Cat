# Round 2 - Push 2: Assumption Audit

### 假设审计表（Assumption Audit）

| 编号 | 所属 Story / 需求 | 隐含假设 | 置信度 (Confidence) | 影响面 (Impact) |
| --- | --- | --- | --- | --- |
| A-01 | Story 1 / `E03-REQ-01` | 仅声明 `UserDataFolder` 与 `StorageConfig` 放在“用户可写目录”，未显式区分具体目录（如 `%LOCALAPPDATA%` vs `%APPDATA%`）及异常回退策略，默认该可写目录在受控 Win10/11 上恒定可用。 | 中 (Medium) | 高 (High) |
| A-02 | Story 1 / `E03-REQ-02` | 假设 `%USERPROFILE%\Documents\MarkdownCat` 与 Documents Known Folder 等价，且首次运行时可直接对该尚未存在的目录校验可写性。 | 低 (Low) | 高 (High) |
| A-03 | Story 1 / `E03-REQ-03` | 假设 Rust Host 能在创建任何 WebView 窗口前，用统一逻辑同时检测出 WebView2 Runtime“缺失”和“损坏”，并仅靠 `tauri.conf.json` 配置即可在 `--no-bundle` 下彻底禁用在线下载器。 | 低 (Low) | 高 (High) |
| A-04 | Story 1 / `E03-REQ-13`, `E03-REQ-14` | 假设 macOS 上未签名/便携二进制可通过 Gatekeeper quarantine 检查，且 `<= 20 MiB` 对 macOS 主二进制或 `.app` bundle 的口径在单架构与通用架构下均可满足。 | 中 (Medium) | 中 (Medium) |
| A-05 | Story 2 / `E03-REQ-04` | 假设剪贴板粘贴图片能直接获取编码好的位图流并命名为 `pasted-YYYYMMDD-HHMMSS.png`（1 秒粒度），未区分系统原生剪贴板（文件句柄/DIB）与 WebView `paste` 事件差异。 | 低 (Low) | 中 (Medium) |
| A-06 | Story 2 / `E03-REQ-05` | 假设 SVG 仅剥离 `<script>`、`on*` 属性和 `http(s):` 外链即可消除 XSS/外连与解析风险，忽略了 `javascript:` URI、`<foreignObject>`、CSS `url(...)` 与 XML 实体膨胀攻击。 | 中 (Medium) | 高 (High) |
| A-07 | Story 2 / `E03-REQ-07` | 假设 `assetProtocol` 在 `<storage_dir>/assets/` 上的作用域可静态生效，未明确用户在运行期初始化或切换 `storage_dir` 时 Host 需动态更新作用域。 | 低 (Low) | 高 (High) |
| A-08 | Story 2 / `E03-REQ-07`, `E03-REQ-08` | 假设仅替换空格、括号与 OS 保留名即可安全用于 Markdown 路径与本地文件，忽略了 `#`/`?`/`%` 等 URL 敏感字符及 Windows 尾部点/空格规范。 | 中 (Medium) | 中 (Medium) |
| A-09 | Story 3 / `E03-REQ-09`, `E03-REQ-10` | 假设 Host 导出 HTML 时能直接从实时内存文档中解析 `./assets/` 引用并完成 Base64 内联，但未界定 Markdown→HTML 渲染在前端还是 Rust 端完成，以及 `asset://` 预览 URL 如何还原。 | 低 (Low) | 高 (High) |
| A-10 | Story 3 / `E03-REQ-11` | 假设等待 `img.complete` 并附加浅色 `@media print` 样式后，调用系统打印即可完整打印多页内容，忽略了滚动容器截断、`naturalWidth === 0` 假完成以及源码编辑态无预览 DOM 的情况。 | 低 (Low) | 高 (High) |
| A-11 | Story 3 / `E03-REQ-12` | 假设缺失/越权 `./assets/` 触发统一非阻塞警告后，HTML 与 PDF 均能自动呈现一致的 fallback alt/占位渲染。 | 中 (Medium) | 中 (Medium) |

---

### 最脆弱的 3 个假设压力测试（Stress-Test of the Three Weakest）

1. **A-09 & A-10（Story 3 / `E03-REQ-09`, `E03-REQ-10`, `E03-REQ-11`）：实时内存文档的 HTML/PDF 导出渲染链路与 `window.print()` 跨平台假设**
   - **压力场景 1（源码模式导出）**：若作者当前处于纯 Markdown 源码编辑视图（未挂载或未同步渲染预览 DOM），点击顶栏导出 PDF 时，`EditorWorkspace` 中根本没有可供 `window.print()` 打印的富文本 DOM 和 `<img>` 元素。
   - **压力场景 2（跨平台打印分页截断）**：桌面编辑器通常采用 `100vh` + `overflow-y: auto` 滚动容器布局。若 `@media print` 仅隐藏顶栏/侧栏并覆盖浅色字体/背景，而未强制将根容器与滚动容器重置为 `height: auto; overflow: visible; display: block`，WebView2（Chromium）和 WKWebView 在系统打印时极易只输出第 1 页并截断后续内容。
   - **压力场景 3（`img.complete` 假阳性与 HTML 路径失配）**：对于加载失败的破损图片（`naturalWidth === 0`），`img.complete` 依然为 `true`，且未调用 `img.decode()` 可能导致大图在打印快照时尚未完成光栅化；同时，若 HTML 导出由前端直接序列化预览 DOM 传给 Host，图片 `src` 已被 Story 2 改写为 `asset://...`，Host 无法按 `./assets/` 匹配；若由 Rust 端直接解析 Markdown 源码生成 HTML，则需额外保证 GFM 表格/代码块与自包含 CSS 样式与前端一致，且多张 `10 MiB` 图片 Base64 膨胀约 33% 后易引发 IPC 载荷过重。

2. **A-02 & A-03（Story 1 / `E03-REQ-02`, `E03-REQ-03`）：受控 Win10/11 路径解析与 WebView2 损坏离线拦截假设**
   - **压力场景 1（企业重定向与 Defender 拦截）**：在开启 OneDrive Known Folder Move 或域控文件夹重定向的 Win10/11 电脑上，`%USERPROFILE%\Documents` 与系统 `FOLDERID_Documents`（Known Folder）指向不同目录，Story 1 用“or”并列会导致实现与测试口径分裂。此外，在首次运行时 `...\MarkdownCat` 目录尚不存在，且若受控终端启用了 Windows Defender 受控文件夹访问（Controlled Folder Access），未签名的 `--no-bundle` `.exe` 在 `Documents` 下创建目录/探针文件会被直接拦截。
   - **压力场景 2（“缺失”与“损坏”的检测时机差异）**：调用 WebView2 Loader 的版本查询 API 仅能捕获“未安装/注册表缺失”；若机器上的 WebView2 Runtime 文件被部分破坏（DLL 损坏或权限异常），往往直到 `CreateCoreWebView2EnvironmentWithOptions` 初始化窗口时才失败。若 Story 未明确在预检阶段或 `Builder` 窗口创建失败回调中统一拦截并弹出 `MessageBoxW`，损坏场景仍可能触发 Tauri 默认错误或延迟崩溃。

3. **A-05 & A-07（Story 2 / `E03-REQ-04`, `E03-REQ-07`）：剪贴板粘贴来源差异与动态 `assetProtocol` 作用域假设**
   - **压力场景 1（剪贴板数据形态差异）**：Windows 下用户在资源管理器 `Ctrl+C` 复制图片文件、用截图工具复制位图、或在浏览器复制图片时，WebView2 `paste` 事件中的 `ClipboardEvent.clipboardData` 行为完全不同（如复制本地文件常拿不到位图流，复制网页图片会带 `text/html` 外链）。此外，`pasted-YYYYMMDD-HHMMSS.png` 精确到秒，1 秒内连续两次粘贴截图会直接撞上 `E03-REQ-08` 的重名提示弹窗，干扰正常连贴体验。
   - **压力场景 2（运行时切换 `storage_dir` 导致预览全部失效）**：Story 1 允许在首次启动或配置失效时通过弹窗选择/修改 `storage_dir`，若 Story 2 仅依赖静态配置 `assetProtocol` 作用域而未要求 Host 在 `storage_dir` 初始化及切换时动态更新 `assetProtocol` scope，所有 `./assets/` 图片在预览中都会因越权被 WebView 拦截。

---

## Findings

1. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `## Requirements` (`E03-REQ-02`) & `## Verification` (`E03-REQ-02`)
   - **What is wrong or missing**: `E03-REQ-02` 将 `%USERPROFILE%\Documents\MarkdownCat` 与 `Documents Known Folder` 并列（“or”），且未定义当目标目录尚不存在时“verify writability”的具体方式（例如是检查父目录权限还是写入临时探针文件并清理），也未说明受控环境（OneDrive 重定向或 Defender 受控文件夹访问）拦截写入时的处理。
   - **Proposed change**: 明确解析优先级（优先调用 Windows Known Folder `FOLDERID_Documents` / `dirs::document_dir()`，不可用时再回退展开 `%USERPROFILE%\Documents` 拼接 `MarkdownCat`）；明确可写性校验采用“若目录不存在则尝试创建（或校验最近已存在父目录并执行临时文件创建/删除探针）”，若被拒绝（含受控文件夹拦截）则在路径弹窗中给出不可写提示并允许改选其他用户目录。

2. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `## Requirements` (`E03-REQ-01`, `E03-REQ-03`) & `## Verification` (`E03-REQ-03`)
   - **What is wrong or missing**: `E03-REQ-01` 未明确 `UserDataFolder` 与 `StorageConfig` 的具体用户可写路径基准（如 `%LOCALAPPDATA%\MarkdownCat`），不利于测试验收与防止双配置散落；`E03-REQ-03` 要求在创建任何 WebView 窗口前对“missing or corrupted” WebView2 Runtime 弹出 `MessageBoxW`，但验证表仅覆盖 `mock init error`，未明确“corrupted”状态的判定边界（版本探测失败 vs 环境初始化失败）及 `tauri.conf.json` 中禁用在线 bootstrapper 的具体配置项。
   - **Proposed change**: 在 `E03-REQ-01` 明确 `UserDataFolder` 与 `StorageConfig` 的具体相对基准（如基于系统 `LocalAppData`/`AppData` 下的应用子目录，并支持环境变量或不可写时回退）；在 `E03-REQ-03` 补充：启动时先执行 WebView2 可用性预检，同时在 WebView 环境初始化失败分支兜底触发同一 `MessageBoxW` 并退出，且在验证项中增加构建配置检查（确认 `webviewInstallMode` 已设为 `skip` 或等效离线模式）。

3. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `## Requirements` (`E03-REQ-13`, `E03-REQ-14`) & `## Verification`
   - **What is wrong or missing**：`E03-REQ-13` 提到受限 MacBook Pro 的 “Gatekeeper quarantine check”，但未说明未签名/ad-hoc 签名便携产物在触发 `com.apple.quarantine` 时的预期行为与验收标准；`E03-REQ-14` 对 macOS 写了 “main binary (or `.app` bundle as configured)”，体积统计口径不唯一，且未区分单架构与 `universal` 二进制。
   - **Proposed change**: 在 `E03-REQ-13` 明确 macOS Gatekeeper 检查的预期结果（如已签名公证则直接打开，若为内部便携未公证构建则记录并验证标准放行流程）；在 `E03-REQ-14` 锁定 macOS 的具体架构与体积统计对象（例如单架构 `aarch64` 主二进制或 `.app` bundle 整体 `<= 20,971,520 bytes`）。

4. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `## Requirements` (`E03-REQ-04`, `E03-REQ-08`)
   - **What is wrong or missing**：`E03-REQ-04` 假设浏览器/WebView 剪贴板粘贴能直接获取图片位图并按 `pasted-YYYYMMDD-HHMMSS.png` 命名，未界定剪贴板含“本地图片文件引用”或“HTML `<img>`”时的处理，且 1 秒粒度命名在连续粘贴截图时会频繁触发 `E03-REQ-08` 的重名警告。
   - **Proposed change**: 明确剪贴板粘贴优先读取原生图像位图流（统一编码为 PNG）及本地图片文件路径；若仅含非图像文本/外链 HTML 则按普通粘贴处理不触发图片导入；建议将自动命名粒度细化至毫秒或自增序号（或明确对 `pasted-*` 同秒碰撞静默递增后缀不弹重名提示，仅对用户显式文件重名弹窗）。

5. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `## Requirements` (`E03-REQ-05`, `E03-REQ-07`)
   - **What is wrong or missing**：`E03-REQ-05` 的 SVG 清洗规则遗漏了 `javascript:` / `data:` URI、`<foreignObject>`、`<style>`/`style` 中的 `url(http(s):...)` 以及 XML 实体扩展（XXE/DoS）防护；`E03-REQ-07` 的文件名清洗仅提及“spaces, brackets, and OS-reserved names”，遗漏了 `#`、`?`、`%` 等会在 URL/Markdown 与 `assetProtocol` 中引发路径截断或解码异常的字符，以及 Windows 尾部 `.` / 空格。
   - **Proposed change**: 在 `E03-REQ-05` 补全 SVG 清洗白名单/黑名单要求：禁用 `DOCTYPE`/外部实体、移除 `<foreignObject>`、`javascript:`/`data:text/html` 属性及 CSS 内 `url(http(s):...)`；在 `E03-REQ-07` 明确文件名清洗将其规范化为安全子集（去除/替换 `#`、`?`、`%` 及尾部 `.`/空格，保留扩展名）。

6. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `## Invariants & Boundaries` & `## Requirements` (`E03-REQ-07`)
   - **What is wrong or missing**: Story 2 要求在严格限定于 `<storage_dir>/assets/` 的 `assetProtocol` 下渲染预览，但未说明当用户在 Story 1 中首次设置或后续切换 `storage_dir` 时，Host 必须动态更新 `assetProtocol` 作用域，否则仅靠静态配置会导致图片预览全部失败。
   - **Proposed change**: 在 `E03-REQ-07` 或 `## Invariants & Boundaries` 增加约束：Host 在完成 `storage_dir` 初始化或切换后，必须动态将 `<storage_dir>/assets/` 注册到 Tauri `assetProtocol` 运行时允许范围（并限制仅该目录）。

7. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `## Requirements` (`E03-REQ-09`, `E03-REQ-10`)
   - **What is wrong or missing**：未明确 HTML 导出的渲染归属与管线：前端预览中图片已是 `asset://` URL，若直接序列化 DOM 给 Rust Host，`E03-REQ-10` 无法按 `./assets/` 匹配；若由 Rust Host 从实时 Markdown 源码独立渲染，Story 3 未说明如何保证 Markdown 扩展语法（表格、代码块）及离线样式与编辑器一致，也未明确缺失资源时的具体占位输出形式（`E03-REQ-12`）。
   - **Proposed change**: 明确规定 HTML 导出的单一渲染路径（推荐由 Rust Host 基于当前内存 Markdown 原文执行确定性渲染并内嵌轻量浅色 CSS，或由前端输出标准 `./assets/` 相对路径 HTML 片段交由 Host 统一内联与清洗）；同时明确 `E03-REQ-12` 中无效/越权图片在 HTML 中的具体 fallback（如保留 `alt` 文本占位容器并移除破损 `src` 或外链）。

8. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `## Requirements` (`E03-REQ-11`) & `## Verification` (`E03-REQ-11`)
   - **What is wrong or missing**：`E03-REQ-11` 仅要求等待 `img.complete` 并应用浅色 `@media print` 样式后调用系统打印，未处理以下三个高发缺陷：(1) 若当前处于源码模式，文档可能未渲染出可打印的预览 DOM；(2) `img.complete` 对加载失败的图片（`naturalWidth === 0`）也为 `true`，且未等待 `img.decode()`；(3) 主界面若使用 `100vh` / `overflow: auto` 容器，打印会被截断为单页。
   - **Proposed change**: 在 `E03-REQ-11` 补充三项硬性要求：导出 PDF 前确保挂载独立的打印预览视图（不受当前源码/预览模式切换影响）；图片就绪检查需结合 `img.complete && (img.naturalWidth === 0 || img.decode())`（带超时/错误兜底）；`@media print` 样式表必须显式重置根容器与滚动容器为 `height: auto; overflow: visible; position: static`，并在验证表中增加“多页长文档跨页打印不被截断”的测试用例。
