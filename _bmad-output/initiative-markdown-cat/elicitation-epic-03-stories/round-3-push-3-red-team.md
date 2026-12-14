# Round 3 - Push 3: Red Team

以下基于 **Red Team（对抗者视角，先攻击后加固）** 对三份 `epic-03` Story 草案的安全边界、离线约束与资源消耗漏洞进行评估。

---

### Red Team 对抗演练：攻击步骤与对应加固

#### Step 1：构造“合法但有毒”的 SVG 与伪装图片，突破 `E03-REQ-05` 黑名单清洗
- **攻击手法**：
  1. **绕过黑名单外链与脚本过滤**：草案在 `E03-REQ-05` 中列举了禁用 `DOCTYPE`/外部实体，以及剥离 `<script>`、`<foreignObject>`、`on*`、`javascript:`/`data:text/html`、`http(s):` 与 CSS `url(http(s):...)`。攻击者只需使用协议相对 URL（`<image href="//evil.com/leak.png">`）、SVG SMIL 动画属性注入（`<set attributeName="href" to="javascript:alert(1)"/>`）、`<use xlink:href="data:image/svg+xml;base64,...">`、`<style>@import url(//evil.com/a.css);</style>` 或 XML 实体编码混淆（`&#x6a;avascript:`）即可绕过字符串/黑名单剥离。虽然页面通过 `<img>` 渲染，但在独立标签页打开 `data:image/svg+xml;base64,...`（HTML 导出产物）时仍可能触发外链请求或脚本执行。
  2. **XML 复杂度炸弹（DoS）**：攻击者上传一个仅 200 KB 的合法 UTF-8 `<svg>`，内部包含数万层嵌套 `<g>` 或高开销滤镜（`<feGaussianBlur stdDeviation="100"/>` 叠加），导致 WebView2 渲染进程 CPU 100% 或 OOM 崩溃。
- **加固方案**：
  - 将 SVG 清洗从“黑名单剥离”改为**严格白名单（Allowlist）XML 解析与重构序列化**：仅保留纯静态图形元素与属性；彻底拒绝 `<style>`/`@import`、`<use>` 外部/Data URI（仅允许文档内 `#id` 引用）、SMIL 动画修改 `href/src`、以及任何非空协议或 `//` 开头的 URI。
  - 在解析阶段强制限制 **最大 XML 节点数、最大嵌套深度与最大属性长度**，超限直接按格式畸形拒绝。

#### Step 2：利用路径穿越变体、Windows 保留设备名与符号链接，突破 `E03-REQ-07 / E03-REQ-08 / E03-REQ-12`
- **攻击手法**：
  1. **保留文件名带扩展名攻击**：`E03-REQ-07` 要求清洗 OS 保留名，但如果攻击者插入 `CON.png`、`NUL.svg` 或 `LPT1.jpg`，仅匹配完整文件名会漏过；在 Windows 上写入 `CON.png` 会因触发保留设备名而失败或引发异常。
  2. **路径穿越变体与符号链接（Symlink/Junction）**：`E03-REQ-12` 仅提到检查 `../`。攻击者可在 Markdown 中写入 `![x](./assets/..%2f..%2fsecret.png)`（URL 编码）、`./assets/.\..\secret.png`（反斜杠）、`file:///C:/...` 绝对路径，或在 `<storage_dir>/assets/` 中预先放入指向敏感文件的符号链接/目录联接（Junction），在 HTML 导出时将宿主机敏感图片或文件 Base64 打包泄露。
- **加固方案**：
  - 文件名清洗采用**字符白名单**（仅保留 ASCII 字母数字、有限安全符号，剥离控制字符及 `U+202E` 等双向控制符），并对**去除扩展名后的 stem** 校验 Windows 保留设备名（`CON`, `PRN`, `AUX`, `NUL`, `COM1-9`, `LPT1-9`）。
  - 所有 `./assets/` 引用在 Host 端先做 URL 解码与路径分隔符规范化，拒绝绝对路径与 `file://`，并通过 `symlink_metadata` 拒绝符号链接/Junction，最终经 `canonicalize()` 确认目标严格位于 `<storage_dir>/assets/` 目录内。

#### Step 3：向 Markdown 注入原生 HTML 与“直接拷入 `assets/` 的未清洗文件”，突破 `E03-REQ-10` 自包含与离线约束
- **攻击手法**：
  1. **Markdown 原生 HTML XSS 与外链追踪**：`E03-REQ-10` 与 `E03-REQ-12` 仅约束了 `./assets/` 图片和 Markdown 图片外链，未约束 Markdown 文本中直接嵌入的原生 HTML（如 `<script>fetch(...)</script>`、`<iframe>`、`<link rel="stylesheet" href="https://evil.com/t.css">`、`<img src="https://evil.com/pixel.png">`、`[click](javascript:alert(1))`）。导出的 `.html` 在其他用户浏览器打开时将触发 Stored XSS 并向外部服务器发起网络请求，直接违背 `INV-3`。
  2. **绕过插入通道的脏资产**：用户通过系统文件管理器直接把未清洗的恶意 `.svg` 或伪装后缀的 `.png` 放进 `<storage_dir>/assets/`。导出 HTML 时，Host 若只检查存在性、非零大小和扩展名而直接 Base64 拼装 `data:<mime>;base64,...`，恶意载荷将被直接封装进导出文件。
- **加固方案**：
  - HTML 导出管线在 Markdown 转 HTML 后必须经过**严格 HTML Sanitizer 白名单**，剥离 `<script>`、`<iframe>`、`<object>`、事件属性、`javascript:`/`data:text/html` 链接及所有外部网络资源引用。
  - HTML 导出与 PDF 预检读取 `./assets/` 文件时，**必须复用 `E03-REQ-05` 的魔数校验与 SVG 白名单清洗**，不可仅信任磁盘文件名后缀。

#### Step 4：通过超大文件、批量拖拽与 Base64 内存放大，打爆 Host 与 WebView2（DoS / OOM）
- **攻击手法**：
  1. **TOCTOU 与全量读入 OOM**：若 Host 在校验 `> 10 MiB` 前先 `fs::read` 整文件，拖入一个 2 GiB 文件或伪造文件即可导致 Host OOM 崩溃。
  2. **批量/高频写入与导出内存放大**：`E03-REQ-04` 未限制单次拖拽文件数量与 `assets/` 总容量，攻击者一次拖入 200 个 10 MiB 文件或高频连按粘贴，可耗尽磁盘/内存。导出 HTML 时，多张 10 MiB 图片 Base64 编码膨胀 33% 并伴随字符串拼接副本，极易触发内存峰值崩溃；PDF 导出时，若图片是“文件体积 < 10 MiB 但解码分辨率高达 20000×20000”的 PNG 像素炸弹，WebView2 等待图片解码（`E03-REQ-11`）时会直接崩溃。
- **加固方案**：
  - 读取任何图片前先用 `metadata().len()` 预检，并用有界流（`Take` 上限 `10,485,761` 字节）读取。
  - 限制单次批量插入的文件数上限（如 ≤ 20 个）与单次导出内联资产总字节预算；对高分辨率图片解码增加像素尺寸上限检查或分块/超时保护，避免无限等待阻塞 PDF 打印流。

#### Step 5：操纵 `%USERPROFILE%` 触发 UNC 出站 NTLM 泄露，并利用 Fallback 路径污染用户数据
- **攻击手法**：
  1. **UNC 路径外连（违反 `INV-3`）**：`E03-REQ-02` 直接展开 `%USERPROFILE%\Documents\MarkdownCat` 并校验创建/可写性。在受控 Windows 环境中，若环境变量 `USERPROFILE` 被设为 `\\attacker.example\share`，Host 在启动阶段校验目录可写性时会立即向远端 SMB 服务器发起出站连接并泄露用户 NTLM 哈希。
  2. **不安全的 Fallback 与配置损坏**：`E03-REQ-01` 仅说明不可写时回退到“another user-writable directory”，未禁止回退到系统共享临时目录（如 `C:\Windows\Temp`），可能导致同机其他用户读取或篡改 `StorageConfig` 与 `UserDataFolder`；此外多实例并发使用同一 `UserDataFolder` 或非原子写入 `StorageConfig` 会导致锁死或 JSON 损坏。
- **加固方案**：
  - Windows 默认文档目录优先通过 `SHGetKnownFolderPath(FOLDERID_Documents)` 解析，并显式拒绝任何 UNC/网络路径（`\\...`）与符号链接。
  - 明确 Fallback 仅限当前用户独占的本地应用数据目录（如 `%LOCALAPPDATA%` 派生子目录），禁止落入公共临时目录；`StorageConfig` 采用“写临时文件 + 原子重命名”落盘。

#### Step 6：利用只读运行目录 DLL 劫持与 WebView2 隐式联网，破坏单文件离线安全
- **攻击手法**：
  1. **DLL 预加载劫持**：单文件 `.exe` 若放置在共享目录或 U 盘，旁路放置恶意 `WebView2Loader.dll` 或系统 DLL，启动时即被加载执行任意代码；若未静态链接 VC++ 运行库，纯净 Win10 机器会直接报系统缺失 DLL 错误，无法到达 `E03-REQ-03` 的友好提示。
  2. **WebView2 隐式出站请求**：即使禁用在线 bootstrapper，WebView2 默认环境仍可能向微软服务发起 SmartScreen 检查、拼写检查词典下载或遥测请求，违反 `INV-3` 完全离线约束。
- **加固方案**：
  - 构建阶段静态链接 CRT 与 `WebView2Loader`，保证真单文件无外部 DLL 依赖；进程入口第一时间调用 `SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32)` 防止同目录 DLL 劫持。
  - 使用只读 API（如 `GetAvailableCoreWebView2BrowserVersionString`）做前置离线检测，并在初始化 WebView2 环境时显式关闭后台联网特性与遥测。

---

## Findings

1. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `E03-REQ-05`、`Invariants & Boundaries`
   - **What is wrong or missing**: SVG 清洗仅依赖黑名单列举（禁用 `DOCTYPE`、剥离 `<script>`/`<foreignObject>`/`on*`/`javascript:`/`data:text/html`/`http(s):`），未拦截协议相对 URI（`//evil.com/...`）、SMIL 动画属性注入（`<set>`/`<animate>` 修改 `href`）、`<use xlink:href="data:...">`、`<style>@import` 以及 XML 实体编码混淆；同时缺少对 XML 节点数量、嵌套深度与滤镜复杂度的限制，易受 XML 复杂度炸弹攻击导致渲染进程 DoS。
   - **Proposed change**: 明确要求采用**白名单（Allowlist）XML 解析器重构序列化**，仅允许静态展示元素与安全属性，拒绝所有外部或协议相对 URI（仅保留 `#id` 片段引用），并强制校验最大节点数与嵌套深度上限。

2. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `E03-REQ-10`、`E03-REQ-12`
   - **What is wrong or missing**: HTML 导出仅对 `./assets/` 图片引用和图片外链做了检查与跳过，未约束 Markdown 渲染产物中的**原生 HTML 标签与链接**（如 `<script>`、`<iframe>`、`<link href="https://...">`、原生 `<img src="https://...">`、`on*` 事件、`javascript:` 链接），导致导出的独立 `.html` 存在 Stored XSS 与静默外链泄露风险；此外，对用户手动放入 `assets/` 的既有文件在导出时未复核魔数与 SVG 清洗，可能将恶意载荷直接 Base64 内联。
   - **Proposed change**: 在 HTML 导出管线中强制接入严格 HTML Sanitizer 白名单（移除脚本、危险标签、内联事件及一切非内联外部资源），并规定导出阶段读取 `./assets/` 时必须重新执行与 `E03-REQ-05` 同等的魔数校验与 SVG 白名单清洗。

3. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `E03-REQ-07`、`E03-REQ-08`；`story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `E03-REQ-12`
   - **What is wrong or missing**: `E03-REQ-12` 仅提及 `../` 路径穿越检查，未覆盖 URL 编码（`%2e%2e`）、Windows 反斜杠（`\`）、绝对路径、`file://` URI 以及 `<storage_dir>/assets/` 内的符号链接/目录联接（Junction）；`E03-REQ-07` 的文件名清洗未明确对**去除扩展名后的 stem** 校验 Windows 保留设备名（如 `CON.png`、`NUL.svg`），也未剥离控制字符与 Unicode 双向控制符。
   - **Proposed change**: 规定所有 `./assets/` 路径在 Host 端先解码并拒绝绝对路径、`file://` 与符号链接，通过 `canonicalize()` 严格锚定在 `<storage_dir>/assets/` 内；文件名清洗改用安全字符白名单并按 stem 拦截所有 Windows 保留设备名。

4. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `E03-REQ-04`、`E03-REQ-05`、`E03-REQ-06`；`story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `E03-REQ-10`、`E03-REQ-11`
   - **What is wrong or missing**: 仅规定了单张图片 `10 MiB` 上限，但未要求先检查文件元信息再有界读取（防止超大文件全量读入导致 Host OOM）；未限制单次批量拖拽/高频粘贴的数量上限及 `<storage_dir>/assets/` 总体积；HTML Base64 导出缺少总资产内存预算，PDF 导出在等待图片解码（`E03-REQ-11`）时缺少高分辨率“像素炸弹”防护与解码超时兜底。
   - **Proposed change**: 要求读入前执行 `metadata().len()` 预检并配合 `10,485,761` 字节有界流读取；设定单次批量插入数量上限、导出内联资产总大小上限，以及 PDF 图片解码超时与最大像素尺寸保护。

5. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `E03-REQ-01`、`E03-REQ-02`
   - **What is wrong or missing**: 直接展开 `%USERPROFILE%\Documents\MarkdownCat` 并校验创建/可写性，若 `USERPROFILE` 被篡改或指向 UNC 网络路径（`\\server\share`），会在启动时触发出站 SMB/NTLM 请求（违反 `INV-3` 离线约束与凭证安全）；`E03-REQ-01` 的目录 fallback 仅描述为“another user-writable directory”，未禁止落入跨用户共享临时目录，且未要求对 `StorageConfig` 做原子写入。
   - **Proposed change**: 优先使用 Windows Known Folder API 解析本地文档路径并显式拒绝 UNC/网络路径与符号链接；限定 fallback 仅可使用当前用户私有本地应用数据目录（禁止公共 Temp），并对 `StorageConfig` 采用临时文件 + 原子重命名写入。

6. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `E03-REQ-01`、`E03-REQ-03`、`E03-REQ-14`
   - **What is wrong or missing**: 未明确要求静态链接 CRT 与 `WebView2Loader` 及启动期 DLL 搜索路径加固，在只读/共享目录运行单文件 `.exe` 时易受同目录 DLL 劫持或因缺系统运行库而无法进入 `E03-REQ-03` 提示；同时未明确禁用 WebView2 自身的后台联网特性（如 SmartScreen、在线拼写检查、遥测）。
   - **Proposed change**: 在 `Invariants & Boundaries` 与构建验证中补充“静态链接 CRT/WebView2Loader + `SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32)` 防劫持”，使用只读 API 执行前置 WebView2 离线检测，并显式关闭 WebView2 后台联网与遥测选项。
