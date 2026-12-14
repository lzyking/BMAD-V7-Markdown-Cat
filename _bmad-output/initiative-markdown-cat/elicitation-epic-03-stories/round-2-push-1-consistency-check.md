# Round 2 - Push 1: Consistency Check

以下为针对 epic-03 三份 Story 草案的一致性检查（Consistency Check）结果：

### 冲突断言对照（Conflicting Claims）

1. **含 XSS/外链的 SVG：清洗导入 vs. 直接拒绝**
   - **断言 A**（`story-portable-image-insertion-and-assets-preview.md` · `Description`、`E03-REQ-05`）：对 SVG 校验有效 UTF-8 `<svg>` XML，并**剥离**（stripped）`<script>`、`on*` 事件属性与外部 `http(s):` 引用后予以接收与渲染。
   - **断言 B**（同文件 · `Verification` 表 `E03-REQ-05, E03-REQ-06` 行、`Verify:` 行）：将 `SVG with <script>/onload/https://` 列为拒绝用例，预期输出为 `Rejected with UNSUPPORTED_IMAGE_FORMAT / IMAGE_TOO_LARGE and user notice`，且 `Verify:` 要求测试 `SVG XSS rejection`。
   - **保留方与原因**：保留**断言 A**。既定约束明确为“UTF-8 XML 校验与 XSS/外链剥离，`<img>` 渲染”；仅当 SVG 非合法 UTF-8 `<svg>` XML（或为 `0 B` / 超 `10 MiB`）时才应拒绝，含 `<script>`/`on*`/`http(s):` 的合法 XML SVG 应被清洗后导入并安全渲染，而非直接拒收。

2. **Windows 默认存储路径：`%USERPROFILE%\Documents\MarkdownCat` vs. `Documents Known Folder`**
   - **断言 A**（`story-win10-11-portable-build-and-default-storage-path.md` · `Description`、`Verification` 表 `E03-REQ-02` 行）：Rust 解析器将 `%USERPROFILE%\Documents\MarkdownCat` 展开为绝对路径并校验可写性。
   - **断言 B**（同文件 · `E03-REQ-02`）：解析并展开 `%USERPROFILE%\Documents\MarkdownCat (or the user's Documents Known Folder)`。
   - **保留方与原因**：保留**断言 A**。在开启 OneDrive 文档备份或文件夹重定向的 Win10/11 环境下，`Documents Known Folder`（如 `OneDrive\Documents`）与 `%USERPROFILE%\Documents` 并非同一路径；保留“or”会导致实现与单测口径打架，且既定约束已明确推荐 `%USERPROFILE%\Documents\MarkdownCat`。

3. **macOS 产物体积上限校验对象：单二进制文件 vs. `.app` bundle**
   - **断言 A**（`story-win10-11-portable-build-and-default-storage-path.md` · `Verification` 表 `E03-REQ-13, E03-REQ-14` 行、`Verify:` 行）：使用 `tauri build --no-bundle` 构建，校验 `Windows --no-bundle .exe <= 20,971,520 bytes (20 MiB)` 与 `macOS target binary <= 20 MiB`。
   - **断言 B**（同文件 · `E03-REQ-14`）：校验 `target-architecture macOS main binary (or .app bundle as configured)` 不超过 `20 MiB`。
   - **保留方与原因**：保留**断言 A**。`--no-bundle` 与 `.app` bundle 属于不同打包形态，`.app` bundle 额外包含图标、plist 等资源，与单二进制体积口径不一致，会导致 CI 字节数校验脚本目标不明确；同时 macOS 端也应补齐 `20,971,520 bytes` 的精确字节上限。

4. **导出警告触发范围：包含无效 `./assets/` 与外链 `http(s)://` vs. 仅限缺失/`0 B`/不可读/路径穿越**
   - **断言 A**（`story-topbar-self-contained-html-and-light-paper-pdf-export.md` · `Description`、`E03-REQ-10`）：`Description` 指出当引用的 `./assets/` 文件 `missing, unreadable, or invalid` 时发出汇总非阻塞警告；`E03-REQ-10` 要求 HTML 导出跳过/中和 `../` 路径穿越与外部 `http(s)://` URL 并给出警告。
   - **断言 B**（同文件 · `E03-REQ-12`、`Verification` 表 `E03-REQ-10` & `E03-REQ-12` 行）：`E03-REQ-12` 仅列举 `missing, 0 bytes, unreadable, or fails path-traversal checks`（遗漏了“格式无效/损坏的 `./assets/` 文件”与“外部 `http(s)://` URL”）；`Verification` 中 `E03-REQ-10` 行也未验证外链或路径穿越的警告输出。
   - **保留方与原因**：保留**断言 A** 的完整口径并向 `E03-REQ-12` 对齐。若 `./assets/` 中存在手动放入的损坏图片或外部 `http(s)://` 链接，HTML 导出按 `E03-REQ-10` 不会内联它们，若 `E03-REQ-12` 不将其纳入汇总警告条件，用户将无感知地得到缺失图片的结果。

5. **导出警告与预处理交互的责任主体：`EditorWorkspace` vs. `Host`**
   - **断言 A**（`story-topbar-self-contained-html-and-light-paper-pdf-export.md` · `E03-REQ-09` 及 `story-portable-image-insertion-and-assets-preview.md` · `E03-REQ-06`）：由 `EditorWorkspace` 触发 PDF 预检并负责向用户展示提示/通知（notice）。
   - **断言 B**（`story-topbar-self-contained-html-and-light-paper-pdf-export.md` · `E03-REQ-12`）：`the Host shall display a single consolidated non-blocking warning`。
   - **保留方与原因**：保留**断言 A** 的职责划分（`Host` 负责资产校验并返回警告载荷，`EditorWorkspace` 负责在界面展示非阻塞汇总警告），以保持三份 Story 中前端 UI 交互与 Rust Host 后端能力的边界一致。

6. **文件名清洗示例与重名自动编号后缀的字符冲突感**
   - **断言 A**（`story-portable-image-insertion-and-assets-preview.md` · `E03-REQ-07` & `Verification` 表 `E03-REQ-07` 行）：`diagram (1).png` 清洗后示例为 `diagram-1.png (or sanitized name)`，且 `E03-REQ-07` 未规定空格/括号的具体替换符。
   - **断言 B**（同文件 · `E03-REQ-08` & `Verification` 表 `E03-REQ-08` 行）：重名碰撞使用 `-1`、`-2` 数字后缀（如 `diagram.png` 碰撞后生成 `diagram-1.png`、`diagram-2.png`）。
   - **保留方与原因**：保留**断言 B** 的 `-1`/`-2` 碰撞后缀规则，并在 `E03-REQ-07` 中明确文件名清洗的确定性规则（例如将空格与括号规范化为单个 `-` 或 `_` 并去除首尾连字符），避免 `Verification` 中出现 `(or sanitized name)` 的不确定表述。

---

## Findings

1. **Location**：`story-portable-image-insertion-and-assets-preview.md` · `Verification` 表 (`E03-REQ-05, E03-REQ-06`) 与 `Verify:` 行
   - **What is wrong or missing**：`E03-REQ-05` 要求对含 `<script>`、`on*`、外部 `http(s):` 的合法 UTF-8 `<svg>` 进行剥离清洗后接收，但 `Verification` 表与 `Verify:` 行却要求将 `SVG with <script>/onload/https://` 作为异常输入拒绝并报错 `UNSUPPORTED_IMAGE_FORMAT`（`SVG XSS rejection`），二者直接矛盾。
   - **Proposed change**：将 `Verification` 表与 `Verify:` 中的 SVG 测试拆分为两项：1）非法 UTF-8 或非 `<svg>` 根节点的畸形 SVG -> 拒绝并报 `UNSUPPORTED_IMAGE_FORMAT`；2）含 `<script>`/`onload`/`https://` 的合法 `<svg>` -> 清洗剥离危险节点与外链后成功导入，并通过 `<img>` 安全渲染。

2. **Location**：`story-win10-11-portable-build-and-default-storage-path.md` · `Requirements` (`E03-REQ-02`)
   - **What is wrong or missing**：`E03-REQ-02` 写了 `%USERPROFILE%\Documents\MarkdownCat (or the user's Documents Known Folder)`，而同文件 `Description`、`Verification` 表及既定约束均仅要求展开 `%USERPROFILE%\Documents\MarkdownCat`。在 OneDrive 重定向场景下两者路径不一致，导致验收标准模糊。
   - **Proposed change**：移除 `(or the user's Documents Known Folder)` 的并列“或”表述，统一固定为展开 `%USERPROFILE%\Documents\MarkdownCat` 为绝对路径并校验可写性。

3. **Location**：`story-win10-11-portable-build-and-default-storage-path.md` · `Requirements` (`E03-REQ-14`) 与 `Verification` 表 (`E03-REQ-13, E03-REQ-14`)
   - **What is wrong or missing**：`E03-REQ-14` 对 macOS 允许 `main binary (or .app bundle as configured)`，与 `Verification` 表的 `macOS target binary <= 20 MiB` 及 `Verify:` 行的 `tauri build --no-bundle` 口径冲突，且 macOS 项未写出精确字节数 `20,971,520 bytes`。
   - **Proposed change**：在 `E03-REQ-14` 中删除 `(or .app bundle as configured)`，统一锁定为 `target-architecture macOS main binary <= 20 MiB (20,971,520 bytes)`。

4. **Location**：`story-topbar-self-contained-html-and-light-paper-pdf-export.md` · `Requirements` (`E03-REQ-10`, `E03-REQ-12`) 与 `Verification` 表 (`E03-REQ-10`, `E03-REQ-12`)
   - **What is wrong or missing**：`Description` 包含 `invalid` 资源警告、`E03-REQ-10` 要求跳过 `../` 与 `http(s)://` 时给出警告，但 `E03-REQ-12` 的条件列表漏掉了“格式无效/损坏的 `./assets/` 文件”与“外部 `http(s)://` URL”；同时 `Verification` 表 `E03-REQ-10` 行未验证跳过外链与路径穿越时的警告输出。
   - **Proposed change**：在 `E03-REQ-12` 的触发条件中补齐 `invalid (malformed/unsupported format)` `./assets/` 文件与 HTML 导出中遇到的外部 `http(s)://` 图片链接（或明确 PDF 导出如何处理外链），并在 `Verification` 表 `E03-REQ-10` 行补充“输出汇总警告”的预期结果。

5. **Location**：`story-topbar-self-contained-html-and-light-paper-pdf-export.md` · `Requirements` (`E03-REQ-09`, `E03-REQ-12`)
   - **What is wrong or missing**：`E03-REQ-09` 由 `EditorWorkspace` 触发 PDF 预检与打印流，而 `E03-REQ-12` 却规定 `the Host shall display a single consolidated non-blocking warning`，与全篇 `Host`（后端文件/校验）和 `EditorWorkspace`（前端通知展示，如 `E03-REQ-06`）的组件边界冲突。
   - **Proposed change**：将 `E03-REQ-12` 修改为 `the Host shall return the missing/invalid asset list and the EditorWorkspace shall display a single consolidated non-blocking warning...`。

6. **Location**：`story-portable-image-insertion-and-assets-preview.md` · `Requirements` (`E03-REQ-07`) 与 `Verification` 表 (`E03-REQ-07`)
   - **What is wrong or missing**：`E03-REQ-07` 仅说替换空格、括号与 OS 保留名，未定义具体替换规则；`Verification` 表却写出 `diagram-1.png (or sanitized name)` 这种不确定的预期结果，容易与 `E03-REQ-08` 的 `-1` 重名后缀混淆。
   - **Proposed change**：在 `E03-REQ-07` 中明确文件名清洗规则（例如非法/空格/括号字符统一替换为 `-` 或 `_` 并折叠连续分隔符），并在 `Verification` 表 `E03-REQ-07` 行给出唯一确定的预期文件名，移除 `(or sanitized name)`。
