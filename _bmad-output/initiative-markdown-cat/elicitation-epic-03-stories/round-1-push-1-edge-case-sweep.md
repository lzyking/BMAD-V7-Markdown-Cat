# Round 1 - Push 1: Edge Case Sweep

### Edge Case Sweep 边界输入评估表

| 边界 / 极端输入 (Boundary Input) | 所属 Story / 需求 | 当前草案的处理方式 (Current Draft Behavior) | 评估状态 |
| --- | --- | --- | --- |
| **空 / 0 字节文件**：插入 `0 B` 的 `.png` 文件 | Story 2 · `E03-REQ-05`, `E03-REQ-06` | 仅声明支持最大 10 MB 与魔数校验，未明确 `0 B` 文件归类为 `UNSUPPORTED_IMAGE_FORMAT` 还是独立错误 | ⚠️ 缺失 |
| **剪贴板无文件名图片**：Ctrl+V 粘贴纯位图/截图数据 | Story 2 · `E03-REQ-04`, `E03-REQ-07`, `E03-REQ-08` | 假设存在原始 `<filename>` 并按 `diagram.png` → `diagram-1.png` 命名，未定义剪贴板粘贴的默认文件名生成规则 | ❌ 失败/缺失 |
| **多文件同时拖入**：一次拖入 3 张图，其中 1 张超 10 MB 或格式非法 | Story 2 · `E03-REQ-04`, `E03-REQ-06` | 仅描述单张图片触发校验与拒绝，未定义批量拖入是“全量回滚”还是“成功部分导入 + 失败项汇总提示” | ⚠️ 缺失 |
| **最大体积边界**：恰好 `10 MB`（`10,485,760 B` vs `10,000,000 B`）图片；安装包恰好 `20 MB` | Story 1 · `E03-REQ-14`；Story 2 · `E03-REQ-05` | 均使用 `10 MB` / `20 MB` 表述，未明确二进制（MiB）还是十进制（MB）字节上限 | ⚠️ 缺失 |
| **畸形 / 恶意 SVG**：带 UTF-8 BOM、空白前导的合法 SVG，或含 `<script>` / `onload=` / 外链的 SVG | Story 2 · `E03-REQ-05`, `AD-14` | `AD-14` 要求“魔数校验”，但 SVG 为文本 XML 无固定二进制魔数，且未定义 XSS/外链清洗规则 | ❌ 失败/缺失 |
| **特殊文件名**：含空格、括号 `a (1).png`、中文、URL 编码 `%20` 或 Windows 保留字 `CON.png` | Story 2 · `E03-REQ-07`；Story 3 · `E03-REQ-10` | 直接拼接 `![alt](./assets/<filename>)`，未要求文件名清洗或 URL 编码，含空格/括号会破坏 Markdown 解析 | ❌ 失败 |
| **连续重名碰撞**：`./assets/` 下已同时存在 `diagram.png` 和 `diagram-1.png` | Story 2 · `E03-REQ-08` | 仅验证“追加数字后缀生成 `diagram-1.png`”，未明确递增循环至首个可用序号（`-2`, `-3`…） | ⚠️ 缺失 |
| **路径穿越输入**：文档中手写 `![x](./assets/../../secret.txt)` 后触发 HTML/PDF 导出 | Story 3 · `AD-14`, `E03-REQ-12` | 仅在 `Invariants & Boundaries` 提及禁止 `../` 穿越，未定义遇到非法相对路径时是静默跳过、告警还是中止导出 | ⚠️ 缺失 |
| **Win10/11 缺失或损坏 WebView2**：Win11 精简版/LTSC 缺失 WebView2，或版本过旧/损坏 | Story 1 · `E03-REQ-03` | 条件仅覆盖 `Windows 10 lacks WebView2 Runtime`，未覆盖 Win11 缺失或运行时损坏场景；未明确必须使用原生 Win32 弹窗并退出进程 | ⚠️ 缺失 |
| **畸形或不可写默认路径**：`StorageConfig` 为损坏 JSON、`%USERPROFILE%\Documents` 不存在或 `.exe` 所在目录只读 | Story 1 · `E03-REQ-01`, `E03-REQ-02` | 仅说明缺失或无效时推荐 `%USERPROFILE%\Documents\MarkdownCat`，未定义目标路径不可写或 WebView2 用户数据目录写入受限时的降级策略 | ⚠️ 缺失 |
| **PDF 导出交互路径矛盾**：顶栏点击 `导出 -> PDF` | Story 3 · `E03-REQ-09` vs `Verification` | `E03-REQ-09` 要求“打开原生保存对话框”，但 Verification 表写的是“或触发 PDF 打印流（triggers PDF print flow）” | ❌ 矛盾 |
| **未保存脏文档 / 空文档导出**：编辑器有未落盘修改或内容为空时点击导出 | Story 3 · `E03-REQ-09`, `E03-REQ-10`, `E03-REQ-11` | 未说明导出读取的是内存实时编辑态还是磁盘文件，也未说明空文档/取消保存对话框时的行为 | ⚠️ 缺失 |
| **SVG / JPG 导出内联**：HTML 导出包含 `.svg`、`.jpg` 及多张近 10 MB 大图 | Story 3 · `E03-REQ-10` | Verification 仅覆盖 `data:image/png;base64,...`，未覆盖 `image/svg+xml`、`image/jpeg` MIME 映射及大体积 Base64 内存/异步阻塞处理 | ⚠️ 缺失 |

---

## Findings

1. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` · `E03-REQ-09` 与 `Verification` 表格
   - **What is wrong or missing**: 需求描述与验收表自相矛盾。`E03-REQ-09` 规定选择 HTML **或 PDF** 时 Host 均应“打开带文档文件名的原生保存对话框”，而 `Verification` 表格却写为“打开 HTML 保存对话框 **或触发 PDF 打印流**”。开发与测试无法判断 PDF 导出应走系统打印对话框（`window.print()`）还是静默生成 `.pdf` 后弹出保存框。
   - **Proposed change**: 明确 PDF 导出交互契约——若采用 WebView 打印流（配合 `@media print`），将 `E03-REQ-09` 拆分为 HTML 弹出原生保存框、PDF 触发系统打印/另存为 PDF 流；若采用后端/无头直出 `.pdf`，则在 `Verification` 中移除“triggers PDF print flow”。

2. **Location**: `story-portable-image-insertion-and-assets-preview.md` · `E03-REQ-04`, `E03-REQ-07`, `E03-REQ-08`
   - **What is wrong or missing**: 剪贴板粘贴（clipboard paste）通常只有二进制位图数据而没有原始文件名，但 `E03-REQ-07` 与 `E03-REQ-08` 均假定存在 `<filename>`（如 `diagram.png`）。同时，未定义文件名包含空格、括号 `()`、方括号 `[]` 或 Windows 非法/保留字符时的处理，直接拼接 `![alt](./assets/<filename>)` 会导致 Markdown 链接语法断裂。
   - **Proposed change**: 补充剪贴板粘贴的默认命名规则（如 `pasted-image-<YYYYMMDD-HHmmss>.png` 或基于时间戳/短哈希），并在 `AD-14` 边界中明确对导入文件名执行安全清洗（替换空格、括号及非法字符为 `-`，并拒绝/转义 Windows 保留字）。

3. **Location**: `story-portable-image-insertion-and-assets-preview.md` · `E03-REQ-05`, `Invariants & Boundaries (AD-14)`
   - **What is wrong or missing**: `AD-14` 要求“魔数校验”，但列表包含 `SVG`。SVG 是纯文本 XML（可能带 UTF-8 BOM、注释或前导空白），不存在固定二进制魔数；且 SVG 可内嵌 `<script>`、`onload` 事件或外部 `xlink:href` 请求，在本地预览与自包含 HTML 导出时构成 XSS 与违反 `INV-3` 离线约束的风险。此外，0 字节文件未明确报错归属。
   - **Proposed change**: 在 `E03-REQ-05` / `Invariants & Boundaries` 中区分位图与矢量图校验：位图（PNG/JPG/WebP/GIF）校验二进制魔数与非零长度；SVG 校验合法 XML 根标签 `<svg>` 并强制剥离脚本、事件属性及外部网络资源引用。

4. **Location**: `story-portable-image-insertion-and-assets-preview.md` · `E03-REQ-04`, `E03-REQ-06`, `E03-REQ-08`
   - **What is wrong or missing**: 缺少批量拖入、无活动文档上下文及连续重名的边界定义：1) 一次拖入多张图片且部分超 10 MB/格式非法时，未定义部分成功还是整体拒绝；2) 尚未打开/创建任何 `.md` 文档或未配置 `storage_dir` 时触发插图，同级 `assets/` 无法定位；3) `diagram.png` 与 `diagram-1.png` 同时存在时未明确循环递增至 `-2`。
   - **Proposed change**: 补充三条确定性规则：多图拖入逐张校验并允许合法项导入、汇总提示失败项；无有效 `storage_dir`/活动文档时禁用插图并提示先设置工作区；重名检测采用递增计数器（`-1`, `-2`, …）直至无冲突。

5. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` · `E03-REQ-03`
   - **What is wrong or missing**: 条件仅限定 `IF Windows 10 lacks WebView2 Runtime`，遗漏了 Windows 11 精简版/企业 LTSC 镜像同样可能缺失或 WebView2 运行时损坏的场景；同时未明确提示框必须为原生 Win32 对话框（因为 WebView2 缺失时无法渲染前端 UI）以及确认后应以非零/干净状态退出进程。
   - **Proposed change**: 将条件扩展为 `IF Windows 10/11 lacks a usable WebView2 Runtime at startup`，并明确要求通过原生 Win32 API（如 `MessageBoxW`）展示离线提示后立即退出，避免进程挂起或尝试拉起在线安装器。

6. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` · `E03-REQ-01`, `E03-REQ-02`, `E03-REQ-14`
   - **What is wrong or missing**: 1) 未说明受控 Windows 下当 `.exe` 位于只读目录（如只读 U 盘或受限目录）时，WebView2 的 `UserDataFolder` 应落在哪个可写用户目录（避免写入 `.exe` 同级目录失败）；2) `StorageConfig` 损坏（如 0 字节或非法 JSON）与 `%USERPROFILE%\Documents` 不可写/被重定向时的处理未定义；3) `20 MB` 上限未明确是 `20 * 1024 * 1024`（MiB）还是 `20,000,000 B`，且 macOS `.app` 是目录包而非单文件，验收口径不一致。
   - **Proposed change**: 显式指定 WebView2 `UserDataFolder` 指向用户可写临时/本地数据目录（零系统受保护目录与注册表写入）；定义 `StorageConfig` 损坏时重置并弹窗推荐默认路径；统一容量单位为精确字节上限（如 `<= 20 MiB` 即 `20,971,520 bytes`，图片 `<= 10 MiB` 即 `10,485,760 bytes`），并区分 Windows `.exe` 单文件与 macOS `.app` 主二进制/包体积检查口径。

7. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` · `E03-REQ-10`, `E03-REQ-12`, `AD-14`
   - **What is wrong or missing**: 1) HTML 导出对非 PNG 图片（尤其是 `.svg` 的 `image/svg+xml`、`.jpg` 的 `image/jpeg`）的 `data:` URI MIME 映射未在验收中覆盖；2) 若文档中手动写入了路径穿越链接（如 `./assets/../../secret.png`）或外链图片（`https://...`），`E03-REQ-10` 仅说“无外部网络链接”，未明确是拦截剥离还是告警跳过；3) `E03-REQ-12` 仅泛称“warn the author”，未区分多图缺失时是否聚合为单条非阻塞告警，以及文件存在但 `0 B`/无读权限时是否等同于缺失处理。
   - **Proposed change**: 规定所有 `./assets/` 引用在规范化路径并确认落在 `<storage_dir>/assets/` 内后，按扩展名/魔数映射标准 MIME（含 `image/svg+xml`）执行 Base64 内联；对路径穿越、缺失、不可读或外部 URL 引用统一跳过并聚合为单条非阻塞导出告警。

8. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` · `E03-REQ-09`, `E03-REQ-11`
   - **What is wrong or missing**: 未定义“未保存的编辑器脏数据”与“空文档/取消操作”边界：用户刚修改正文或刚插入图片尚未保存时点击导出，未明确导出源是编辑器实时内容还是磁盘已保存版本；深色主题下若存在未完成解码的图片或内置组件颜色未在 `@media print` 覆盖，可能导致 PDF 导出空白或浅色背景配浅色文字。
   - **Proposed change**: 明确导出始终基于当前活动编辑器的最新内存内容（无需强制先保存文档），取消保存对话框时静默中止；在 `E03-REQ-11` 的验收条件中补充等待所有已内联/本地图片加载完成（`img.complete`）后再触发打印，并显式覆盖正文、代码块及表格在 `@media print` 下的浅底深字对比度。
