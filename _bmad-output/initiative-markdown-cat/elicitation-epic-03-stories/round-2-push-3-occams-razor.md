# Round 2 - Push 3: Occam's Razor

### Occam's Razor 评估：竞品版本对比与最简充分版本

这 3 份 epic-03 Story 的核心目标非常清晰：在已定约束（离线受控 Win10/11、`--no-bundle <= 20 MiB`、用户可写目录、`./assets/` 本地图片与校验、顶栏自包含 HTML 与浅色纸面 PDF 导出）下，为开发、QA 与自动化验收提供可测试的需求边界。

在对比不同详细程度的写法时，存在三个典型版本：
1. **当前草案（过度细化与实现侵入版）**：把内部 IPC 命名（`import_image_*`）、内部错误枚举名（`UNSUPPORTED_IMAGE_FORMAT`、`IMAGE_TOO_LARGE`）、特定 Win32 API（`MessageBoxW`）、特定 DOM 属性（`img.complete`）、特定主题名（`Obsidian Studio`）以及双轨路径/模糊断言（`Known Folder` 备选、`(or .app bundle as configured)`、`(or sanitized name)`、`skipping/neutralizing`）直接写进 Story 需求与 Verification。这会导致 Story 与代码实现强耦合，且部分测试断言自相矛盾或不可判定。
2. **过度精简版（信息不足版）**：仅保留一句话描述（如“支持离线启动、图片插入与导出”），去掉文件大小上限、校验边界与失败降级行为。这无法满足受控内网环境的安全与验收要求，不可取。
3. **最简充分版本（推荐）**：
   - **Story 1（Win10/11 绿色单文件适配与默认路径）**：保留离线、`--no-bundle <= 20 MiB`、禁用在线 bootstrapper、`UserDataFolder` 落用户可写目录、`%USERPROFILE%\Documents\MarkdownCat` 展开与可写校验；仅约束“在创建 WebView 前弹出系统原生离线阻塞提示并无外网请求干净退出”，去掉 `MessageBoxW`、固定提示文案、双轨路径备选和 `.app` 模糊口径。
   - **Story 2（便携图片插入与 `./assets/` 预览）**：保留三入口（拖拽/粘贴/`/`）、光栅魔数校验 + SVG UTF-8 XML 与 XSS/外链剥离 + `<img>` 渲染、`<= 10 MiB`、平铺根目录 + `./assets/` 大小写不敏感重名递增；Verification 仅断言可观察结果（落盘路径、Markdown 语法、提示信息），去掉 `import_image_*` 与内部错误码，并修正会与重名规则混淆的示例文件名。
   - **Story 3（顶栏 HTML 与浅色纸面 PDF 导出）**：保留顶栏触发、原生保存框 `<stem>.html`、Base64 内联 `./assets/`、PDF 导出前 `./assets/` 预检与 `@media print` 浅色纸面样式；将 `img.complete` 简化为“等待所有图片加载/解码完成”，将 `../` 越权、缺失/`0 B`、外链统一收口为“不发起外网/越权请求，保留 alt/占位降级并在单条汇总警告中提示”。

---

## Findings

1. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `Requirements / E03-REQ-03` 及 `Verification / E03-REQ-03`
   - **What is wrong or missing**: 直接规定了 Win32 API（`MessageBoxW`）和具体提示文案（`with instructions to contact IT or install the WebView2 Evergreen Standalone offline package`），属于底层实现细节和文案细节侵入 Story 需求与验收。
   - **Proposed change**: 改为描述可观察行为契约：“在创建任何 WebView 窗口前检测 WebView2 Runtime 是否缺失或损坏；若不可用，则弹出不依赖 WebView 的系统原生阻塞式离线错误提示（说明需联系 IT 或离线安装 WebView2 Runtime），并在零外网请求下干净退出”。

2. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `Requirements / E03-REQ-02`
   - **What is wrong or missing**: 同时写了 `%USERPROFILE%\Documents\MarkdownCat` 与 `(or the user's Documents Known Folder)` 两套路径解析口径，与 `Verification` 中“Rust resolver expands `%USERPROFILE%\Documents\MarkdownCat`”不一致，给实现与测试制造歧义。
   - **Proposed change**: 删除 `(or the user's Documents Known Folder)`，统一为单一确定口径：将 `%USERPROFILE%\Documents\MarkdownCat` 展开为绝对路径并校验可写性。

3. **Location**: `story-win10-11-portable-build-and-default-storage-path.md` — `Requirements / E03-REQ-14`
   - **What is wrong or missing**: macOS 体积上限写成 `target-architecture macOS main binary (or .app bundle as configured)`，括号内的模糊备选会导致 `CI byte-size assertion script` 无法确定到底检查主二进制还是整个 `.app` 包。
   - **Proposed change**: 删除 `(or .app bundle as configured)`，明确 CI 仅校验目标架构的 macOS 主二进制文件体积 `<= 20 MiB`（`20,971,520 bytes`）。

4. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `Verification / E03-REQ-04`, `E03-REQ-05, E03-REQ-06`
   - **What is wrong or missing**: 在 Story 验收表里硬编码了内部 IPC 命令前缀（`import_image_*`）和内部错误枚举名（`UNSUPPORTED_IMAGE_FORMAT`、`IMAGE_TOO_LARGE`），把 `contract.md` 的接口契约泄漏到了 Story 行为测试中。
   - **Proposed change**: 移除 `import_image_*`、`UNSUPPORTED_IMAGE_FORMAT`、`IMAGE_TOO_LARGE`，改为断言可观察结果（图片被复制到 `<storage_dir>/assets/`、文档插入 `./assets/<filename>`、UI 显示格式不支持或超限拒绝提示）。

5. **Location**: `story-portable-image-insertion-and-assets-preview.md` — `Verification / E03-REQ-07`
   - **What is wrong or missing**: 测试输入 `diagram (1).png` 净化后变成 `diagram-1.png`，在视觉与命名上直接和 `E03-REQ-08` 的重名自增后缀（`-1`）混淆；同时断言中的 `(or sanitized name)` 使预期结果不确定。
   - **Proposed change**: 将测试输入换为不带数字后缀的文件名（例如 `my diagram.png` -> `my-diagram.png`），并删除 `(or sanitized name)`，使净化规则测试结果唯一确定。

6. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `Requirements / E03-REQ-11` 及 `Verification / E03-REQ-11`
   - **What is wrong or missing**: 规定了具体 DOM 属性 `img.complete`（既是前端实现细节，且在图片加载失败或未完成解码时并不可靠），并在 Verification 中硬编码了特定主题名 `Obsidian Studio`。
   - **Proposed change**: 将 `img.complete` 替换为“等待所有已渲染图片完成加载/解码后再触发打印”；将 `Obsidian Studio` 改为“任意深色主题（dark theme）”，避免测试与特定主题命名耦合。

7. **Location**: `story-topbar-self-contained-html-and-light-paper-pdf-export.md` — `Requirements / E03-REQ-10` 及 `E03-REQ-12`
   - **What is wrong or missing**: `E03-REQ-10` 写了 `skipping/neutralizing any ../ traversal paths or external http(s):// URLs with a warning`（“跳过还是中和”语义模糊），且与 `E03-REQ-12` 中 `../` 越权、缺失/`0 bytes`/不可读资源触发“单条汇总非阻塞警告 + alt/占位渲染”存在规则重叠与割裂。
   - **Proposed change**: 将异常引用处理收口为单一规则：导出仅解析/内联合法的 `./assets/` 本地图片；任何缺失/`0 bytes`/不可读的 `./assets/` 文件、`../` 越权路径及外部 `http(s)://` URL 均不发起读取或网络请求，统一降级为 alt/占位渲染并汇总到同一条非阻塞警告中提示。
