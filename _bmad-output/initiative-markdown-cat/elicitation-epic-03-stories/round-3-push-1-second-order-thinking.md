# Round 3 - Push 1: Second-Order Thinking

以下基于 **Second-Order Thinking**（一阶效果 -> 二阶连锁后果 -> 应对措施）对 epic-03 的 3 份 Story 草案进行评估。

### 关键机制的二阶推演

1. **Windows 默认路径展开与 `UserDataFolder` 回退（Story 1: E03-REQ-01, E03-REQ-02）**
   - **一阶效果**：在受控 Win10/11 上，Host 展开 `%USERPROFILE%\Documents\MarkdownCat` 作为默认推荐存储目录，并将 WebView2 `UserDataFolder` 与 `StorageConfig` 写入用户可写本地应用数据目录（不可写时回退到其他可写目录）。
   - **引发的二阶连锁后果**：企业受控机器常启用 OneDrive 文档重定向或 Windows Defender 受控文件夹访问（Controlled Folder Access），导致 `%USERPROFILE%\Documents` 表面存在但实际写入被拦截或触发同步锁；若弹窗仍预填该不可写路径却未给出替代推荐路径，新用户首次启动就会卡在权限报错。另一方面，若 `UserDataFolder` 回退到临时目录（如 `%TEMP%`）且未做实例隔离或稳定目录约定，系统清理或从不同目录双开 `.exe` 时会导致 WebView2 数据锁冲突或配置丢失。
   - **应对措施**：在 Story 1 中补充默认路径不可写时的二级回退推荐策略（如回退至 `%LOCALAPPDATA%\MarkdownCat\Documents` 或留空提示选择），并明确 `UserDataFolder` 回退目录需持久稳定且绑定单实例/唯一子目录策略。

2. **WebView2 缺失/损坏的启动前离线拦截（Story 1: E03-REQ-03）**
   - **一阶效果**：禁用在线 bootstrapper，在创建 WebView 窗口前（及初始化失败兜底时）弹出不依赖 WebView 的系统原生阻塞错误框并干净退出。
   - **引发的二阶连锁后果**：在受控环境或杀软拦截下，WebView2 往往不是“完全不存在”，而是仅部分 DLL 被隔离或注册表残缺，直到环境初始化阶段才报错；如果此时已经创建了部分窗口句柄或空 `UserDataFolder`、或者原生弹窗未置顶/未返回非零退出码，用户会看到闪退、弹窗被遮挡或留下脏状态，且自动化验收难以判定失败。
   - **应对措施**：明确“干净退出”需包含非零退出码、不残留半创建窗口与空目录，并在 Verification 中补充“模拟 WebView2 环境初始化失败（非仅缺失）”的验证用例。

3. **多入口图片插入、文件名清洗与大小写不敏感判重（Story 2: E03-REQ-04, E03-REQ-07, E03-REQ-08）**
   - **一阶效果**：支持拖拽、剪贴板粘贴（`pasted-YYYYMMDD-HHMMSS-mmm.png`）和 `/` 命令插入图片；清洗文件名并按大小写不敏感 `-1/-2` 递增判重后拷贝至 `<storage_dir>/assets/`。
   - **引发的二阶连锁后果**：多图批量拖拽或同一毫秒内快速连续触发插入时，若“判重”与“磁盘写入”非串行/原子化，并发请求会计算出相同的 `-1` 文件名并互相覆盖丢图；此外，当前清洗列表仅列举了空格、方括号、`#`、`?`、`%`、末尾点/空格和 OS 保留名，未覆盖 Markdown 链接敏感字符 `(` `)` 及 Windows 路径非法字符 `< > : " / \ | *`，一旦文件名含 `)` 会直接破坏 `![alt](./assets/a)b.png)` 语法。
   - **应对措施**：在 Story 2 中要求同一工作区内的图片判重与写入必须串行化（或原子占位），并将清洗字符集补全至 Markdown 链接分隔符 `()` 及全量 OS 非法字符，同时明确 OS 保留名仅替换 stem 而保留合法扩展名。

4. **SVG 清洗与 `storage_dir` 切换下的 `assetProtocol` 作用域（Story 2: E03-REQ-05, E03-REQ-07）**
   - **一阶效果**：对 SVG 做 UTF-8 `<svg>` XML 校验，剥离 `DOCTYPE`、`<script>`、`<foreignObject>`、`on*`、`javascript:`/`data:text/html` 及 `http(s):` 外链后通过 `<img>` 渲染；并在 `storage_dir` 切换时动态更新 `assetProtocol` 允许目录。
   - **引发的二阶连锁后果**：如果合法 SVG 中包含 `data:image/svg+xml` 嵌套 URI（例如 `<use href="data:image/svg+xml;...">`）或 `vbscript:`，现有黑名单会漏过；若危险节点被剥离后只剩空 `<svg>`，仍会被当成有效图片导入。更隐蔽的是，用户切换 `storage_dir` 后，若新旧目录都有 `./assets/diagram.png` 且前端未刷新/隔离 `asset://` 预览 URL 或缓存，预览区会继续显示旧工作区的缓存图片。
   - **应对措施**：补充禁止 `data:image/svg+xml` 等非位图 `data:` URI 及空 SVG 拒绝条件，并在 `storage_dir` 切换时要求预览层重载图片资源以消除跨工作区同名资产缓存串扰。

5. **HTML 自包含导出与 Base64 内联校验（Story 3: E03-REQ-10, E03-REQ-12）**
   - **一阶效果**：Host 确定性渲染实时内存 Markdown，将有效 `./assets/` 图片转为 `data:<mime>;base64,...` 内联进单个 `.html` 文件，跳过缺失/损坏/越权/`http(s)://` 图片并汇总警告。
   - **引发的二阶连锁后果**：用户完全可能直接把未经软件导入校验的 `.svg` 放进 `<storage_dir>/assets/` 再导出；若导出端只做存在性与扩展名检查而未对 SVG 再次执行外链与危险标签剥离，导出 HTML 会违背“零外链”约束。同时，Story 只写了 `./assets/`，未界定无 `./` 前缀的 `assets/foo.png`、URL 编码路径（如 `./assets/my%20diagram.png`）如何解码判重与防越权，以及“without preserving external network links”是否只针对图片外链而不误伤正文普通超链接 `[link](https://...)`。
   - **应对措施**：明确 HTML 导出前对 `assets/*.svg` 复用导入期的清洗/外链检测规则，规范相对路径解码与归一化后的 `../` 越权拦截，并明确“禁用外链”仅针对媒体/资源引用而非剥离正文文本超链接。

6. **浅色纸面 PDF 导出、图片解码等待与警告时序（Story 3: E03-REQ-09, E03-REQ-11, E03-REQ-12）**
   - **一阶效果**：PDF 导出先做 Host 预检，挂载可打印视图，等待图片加载/解码完成，应用 `@media print` 浅色样式并重置根/滚动容器，隐藏 chrome 后调用系统打印，并在异常时展示单条非阻塞汇总警告。
   - **引发的二阶连锁后果**：`window.print()` 在桌面 WebView 中会同步阻塞渲染与交互：若在调用打印前刚弹出非阻塞警告 Toast，系统打印对话框会立刻遮挡/冻结界面，用户根本看不到警告；若大图解码无超时保护或用户连续点击导出，UI 会卡死或重入；而在源码模式下临时挂载可打印视图并修改全局容器样式后，若用户取消打印或打印失败，缺少 `afterprint`/异常恢复机制会导致编辑器回不去原源码视图或丢失滚动位置。
   - **应对措施**：明确“预检发现问题 -> 先展示汇总警告（或确认继续）再触发打印”的时序、图片解码超时阈值与导出按钮防重入锁，并要求在打印结束/取消/异常时无条件卸载临时打印视图并恢复编辑器模式与滚动状态。

---

## Findings

1. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `Requirements / E03-REQ-01, E03-REQ-02`
   - **What is wrong or missing**: 仅规定在 Windows 上展开 `%USERPROFILE%\Documents\MarkdownCat` 并校验可写性，未处理企业受控环境中 `Documents` 被 OneDrive 重定向或受 Defender 受控文件夹访问拦截时的“二级推荐回退路径”，也未明确 `UserDataFolder` 回退到其他可写目录时的路径稳定性与多实例并发锁冲突保护。
   - **Proposed change**: 在 `E03-REQ-02` 中补充“当 `%USERPROFILE%\Documents\MarkdownCat` 不可创建或不可写时，自动回退推荐用户可写应用数据子目录（或留空并标注原因）”的策略；在 `E03-REQ-01` 中明确 `UserDataFolder` 回退路径需具备跨启动稳定性且避免只读目录/并发实例写入冲突。

2. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `Requirements / E03-REQ-03` & `Verification`
   - **What is wrong or missing**: 提到在 WebView 环境初始化失败时兜底弹出原生离线提示并“exit cleanly”，但未明确非零退出码、禁止残留半创建窗口或空配置目录的要求，且 Verification 仅覆盖 `mock init error` 和干净 Win10 VM，缺少“WebView2 注册表存在但二进制损坏/被杀软隔离”的真实半残场景验证。
   - **Proposed change**: 在 `E03-REQ-03` 中补充原生弹窗需置顶阻塞、退出时返回非零退出码且不残留窗口/空目录；在 Verification 表格中增加模拟 WebView2 运行时部分文件缺失/损坏触发初始化失败兜底的测试项。

3. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `Requirements / E03-REQ-04, E03-REQ-07, E03-REQ-08`
   - **What is wrong or missing**: 多图拖拽或同毫秒连续粘贴时，未规定“大小写不敏感判重 + 文件拷贝”的串行/原子性，并发下会产生文件名冲突覆盖；此外，文件名清洗列表遗漏了会破坏 Markdown 图片语法的圆括号 `()` 及 Windows 全量路径非法字符（`< > : " / \ | *`），且未明确 OS 保留名替换是否仅针对 stem（保留扩展名）。
   - **Proposed change**: 在 `E03-REQ-07` / `E03-REQ-08` 中补充：插入队列需对同一 `storage_dir/assets/` 的判重与写入做串行或原子占位；文件名清洗需覆盖 `()` 与 OS 非法字符，且 OS 保留名检测仅替换 stem 部分并保留合法图片扩展名。

4. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `Requirements / E03-REQ-05` & `Invariants & Boundaries`
   - **What is wrong or missing**: SVG 清洗黑名单只列出了 `javascript:` / `data:text/html` 和 `http(s):`，未拦截 `data:image/svg+xml` 嵌套或 `vbscript:` 等其他可执行 URI，也未定义“剥离后为空 `<svg>`”的处理；同时未明确 `storage_dir` 切换更新 `assetProtocol` 作用域后，如何防止新旧工作区同名 `./assets/<name>` 的浏览器缓存串图。
   - **Proposed change**: 在 `E03-REQ-05` 中将 SVG URI 白名单限定为仅允许安全内部 `#id` 引用或位图 `data:image/(png|jpeg|webp|gif)`，并拒绝剥离后无有效绘制节点的空 SVG；在 `E03-REQ-07` 中补充 `storage_dir` 切换时需刷新预览图片缓存。

5. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `Requirements / E03-REQ-10, E03-REQ-12`
   - **What is wrong or missing**: HTML 导出未说明对用户手动放入 `assets/` 的 SVG 是否再次执行外链与危险标签检测/剥离；未明确 `assets/foo.png`（省略 `./`）或 URL 编码路径（`%20`）的归一化与防 `../` 越权规则；“without initiating or preserving external network links”表述易引起歧义，可能让开发误删正文中的普通 `https://` 文本超链接。
   - **Proposed change**: 在 `E03-REQ-10` 中明确：路径需先 URL 解码并归一化再校验是否严格位于 `assets/` 内；对导出引用的 SVG 复用 `E03-REQ-05` 的外链/危险元素检查；明确“不保留外链”针对的是媒体/资源加载标签（如 `<img>`、CSS `url()`），而非删除普通 Markdown 文本超链接。

6. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `Requirements / E03-REQ-09, E03-REQ-11, E03-REQ-12`
   - **What is wrong or missing**: 未定义“非阻塞汇总警告”与模态 `window.print()` 之间的展示时序（打印框弹出后会阻塞并遮挡刚挂载的警告）；未规定图片 `load/decode` 等待的超时上限与导出防重入锁；未明确在源码模式下挂载临时可打印视图后，打印完成/取消/失败时的 DOM 卸载与滚动/光标状态恢复。
   - **Proposed change**: 在 `E03-REQ-11` 与 `E03-REQ-12` 中补充：PDF 导出期间禁用重复触发并设置图片解码超时回退；若预检存在缺失/异常资产，先展示汇总警告并待状态可见后再拉起打印（或提供继续打印）；打印结束/取消/异常时必须卸载可打印视图并恢复原编辑模式与滚动位置。
